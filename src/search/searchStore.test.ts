import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type MusicFailure, MusicServiceError } from '../music/errors.ts';
import { createFakeMusicService } from '../music/fake.ts';
import type { SearchResults } from '../music/types.ts';
import { createSearchStore } from './searchStore.ts';

interface Call {
  term: string;
  signal: AbortSignal | undefined;
  reply(name?: string): Promise<void>;
  fail(failure: MusicFailure): Promise<void>;
}

const found = (name: string): SearchResults => ({
  artists: [{ id: name, name }],
  albums: [],
  songs: [],
});

function setUp() {
  const calls: Call[] = [];
  const service = {
    ...createFakeMusicService(),
    search(term: string, options?: { signal?: AbortSignal }) {
      return new Promise<SearchResults>((resolve, reject) => {
        calls.push({
          term,
          signal: options?.signal,
          async reply(name = term) {
            resolve(found(name));
            await vi.advanceTimersByTimeAsync(0);
          },
          async fail(failure) {
            reject(new MusicServiceError(failure));
            await vi.advanceTimersByTimeAsync(0);
          },
        });
      });
    },
  };
  const settled: string[] = [];
  const announced: string[] = [];
  const store = createSearchStore(service, {
    announce: (text) => announced.push(text),
    onSettle: (term) => settled.push(term),
  });
  store.enter('');
  return { store, calls, settled, announced };
}

let app: ReturnType<typeof setUp>;
beforeEach(() => {
  vi.useFakeTimers();
  app = setUp();
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const last = () => app.calls.at(-1) as Call;
const shown = () => app.store.get().results?.found.artists[0]?.name;

async function search(term: string) {
  app.store.type(term);
  app.store.submit();
}

describe('when to search', () => {
  test('400ms after typing stops, once', async () => {
    app.store.type('lan');
    await wait(0.3);
    app.store.type('lanterns');
    await wait(0.39);
    expect(app.calls).toHaveLength(0);
    await wait(0.01);
    expect(app.calls.map(({ term }) => term)).toEqual(['lanterns']);
    expect(app.settled).toEqual(['lanterns']);
  });

  test('at once on Enter, and not again when the pause ends', async () => {
    await search('lanterns');
    await wait(1);
    expect(app.calls).toHaveLength(1);
  });

  test('never for spaces, and clearing the box clears the results', async () => {
    app.store.type('   ');
    await wait(1);
    expect(app.calls).toHaveLength(0);
    await search('lanterns');
    await last().reply();
    app.store.type('');
    expect(app.store.get()).toMatchObject({ settledTerm: '' });
    expect(app.store.get().results).toBeUndefined();
  });

  test('not again for the same words', async () => {
    await search('lanterns');
    await last().reply();
    await search('lanterns ');
    expect(app.calls).toHaveLength(1);
  });
});

describe('an older search', () => {
  test('is aborted by a newer one, and its late reply is ignored', async () => {
    await search('old');
    const old = last();
    await search('new');
    expect(old.signal?.aborted).toBe(true);
    await last().reply();
    await old.reply();
    expect(shown()).toBe('new');
  });

  test('replying first shows nothing', async () => {
    await search('old');
    const old = last();
    await search('new');
    await old.reply();
    expect(shown()).toBeUndefined();
    expect(app.store.get().searching).toBe(true);
  });

  test('failing late does not show an error', async () => {
    await search('old');
    const old = last();
    await search('new');
    await old.fail({ kind: 'offline' });
    expect(app.store.get().problem).toBeUndefined();
  });

  test('does not bring results back after the box is cleared', async () => {
    await search('old');
    app.store.type('');
    await last().reply();
    expect(shown()).toBeUndefined();
    expect(app.store.get().searching).toBe(false);
  });

  test('keeps its results on show until the new ones arrive', async () => {
    await search('old');
    await last().reply();
    await search('new');
    expect(shown()).toBe('old');
    expect(app.store.get().searching).toBe(true);
  });
});

test('says nothing about results that arrive on another screen', async () => {
  app.store.type('lanterns');
  app.store.submit();
  app.store.leave();
  await app.calls[0]?.reply();
  expect(app.store.get().results?.term).toBe('lanterns');
  expect(app.announced).toEqual(['Searching…']);
});

test('announces what was found', async () => {
  await search('lanterns');
  await last().reply();
  expect(app.announced).toEqual(['Searching…', '1 artist, 0 albums, 0 songs']);
});

test('offline waits for her to try again', async () => {
  await search('lanterns');
  await last().fail({ kind: 'offline' });
  await wait(1000);
  expect(app.calls).toHaveLength(1);
  expect(app.store.get().problem).toEqual({
    kind: 'failed',
    failure: { kind: 'offline' },
  });
  app.store.tryAgain();
  await last().reply();
  expect(shown()).toBe('lanterns');
  expect(app.store.get().problem).toBeUndefined();
});

describe('a refused search', () => {
  const refused: MusicFailure = { kind: 'rate-limited' };

  test('retries after 30 seconds, 2 minutes and 5 minutes, then stops', async () => {
    await search('lanterns');
    for (const [index, seconds] of [30, 120, 300].entries()) {
      await last().fail(refused);
      expect(app.store.get().problem).toEqual({ kind: 'waiting', seconds });
      await wait(seconds - 1);
      expect(app.calls).toHaveLength(index + 1);
      await wait(1);
      expect(app.calls).toHaveLength(index + 2);
    }
    await last().fail(refused);
    expect(app.store.get().problem).toEqual({ kind: 'stopped' });
    await wait(3600);
    expect(app.calls).toHaveLength(4);

    app.store.tryAgain();
    expect(app.calls).toHaveLength(5);
    await last().fail(refused);
    expect(app.store.get().problem).toEqual({ kind: 'stopped' });
  });

  test("uses Apple's wait when it is longer", async () => {
    await search('lanterns');
    await last().fail({ kind: 'rate-limited', retryAfterSeconds: 90 });
    expect(app.store.get().problem).toEqual({ kind: 'waiting', seconds: 90 });
  });

  test('sends nothing typed during the wait, then only the newest', async () => {
    await search('lanterns');
    await last().fail(refused);
    await search('night');
    await search('night bus');
    expect(app.calls).toHaveLength(1);
    expect(app.settled.at(-1)).toBe('night bus');
    await wait(30);
    expect(app.calls.map(({ term }) => term)).toEqual([
      'lanterns',
      'night bus',
    ]);
  });

  test('clearing the box does not get round the wait', async () => {
    await search('lanterns');
    await last().fail(refused);
    app.store.type('');
    await search('night');
    expect(app.calls).toHaveLength(1);
  });

  test('starts afresh once a search works', async () => {
    await search('lanterns');
    await last().fail(refused);
    await wait(30);
    await last().reply();
    await search('night');
    await last().fail(refused);
    expect(app.store.get().problem).toEqual({ kind: 'waiting', seconds: 30 });
  });

  test('keeps earlier results', async () => {
    await search('lanterns');
    await last().reply();
    await search('night');
    await last().fail(refused);
    expect(app.store.get().results?.term).toBe('lanterns');
  });

  test('retries only while she can see it, or as soon as she is back', async () => {
    await search('lanterns');
    await last().fail(refused);
    app.store.setVisible(false);
    await wait(60);
    expect(app.calls).toHaveLength(1);
    app.store.setVisible(true);
    expect(app.calls).toHaveLength(2);

    await last().fail(refused);
    app.store.leave();
    await wait(60);
    app.store.enter('lanterns');
    expect(app.calls).toHaveLength(2);
    await wait(60);
    expect(app.calls).toHaveLength(3);
  });
});

describe('coming back to the screen', () => {
  test('keeps the search', async () => {
    await search('lanterns');
    await last().reply();
    app.store.leave();
    app.store.enter('lanterns');
    expect(app.calls).toHaveLength(1);
    expect(shown()).toBe('lanterns');
  });

  test('searches for the words in a new address', async () => {
    app.store.setFilter('songs');
    app.store.enter('June & the Lanterns');
    expect(app.store.get()).toMatchObject({
      term: 'June & the Lanterns',
      filter: 'all',
    });
    expect(last().term).toBe('June & the Lanterns');
  });

  test('picks up words typed just before leaving', async () => {
    app.store.type('lanterns');
    app.store.leave();
    await wait(1);
    expect(app.settled).toEqual([]);
    app.store.enter('');
    expect(app.settled).toEqual(['lanterns']);
    expect(last().term).toBe('lanterns');
  });
});
