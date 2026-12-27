import { beforeEach, describe, expect, test } from 'vitest';
import { MusicServiceError } from '../music/errors.ts';
import { createFakeMusicService, makeSong } from '../music/fake.ts';
import type { Album, Song } from '../music/types.ts';
import { createPicksStore } from './picksStore.ts';

const harbour: Album = {
  id: 'harbour',
  title: 'Harbour Lights',
  artist: 'Kites',
};
const night: Album = { id: 'night', title: 'Night Bus', artist: 'Oslo' };
const onAlbum = (album: Album, count: number) =>
  Array.from({ length: count }, (_, index) =>
    makeSong({
      id: `${album.id}${index + 1}`,
      title: `${album.title} ${index + 1}`,
      albumId: album.id,
    }),
  );
const harbourSongs = onAlbum(harbour, 3);
const nightSongs = onAlbum(night, 2);

/** Replies to getAlbumSongs only when told to. */
function setUp() {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
  const calls = new Map<
    string,
    { reply(songs: Song[]): void; fail(error: unknown): void }
  >();
  const signals: (AbortSignal | undefined)[] = [];
  const service = {
    ...createFakeMusicService(),
    getAlbumSongs(id: string, options?: { signal?: AbortSignal }) {
      signals.push(options?.signal);
      return new Promise<Song[]>((reply, fail) => {
        calls.set(id, { reply, fail });
      });
    },
  };
  const announced: string[] = [];
  const store = createPicksStore(service, storage, (text) =>
    announced.push(text),
  );
  const ids = () => store.get().picks.items.map(({ song }) => song.id);
  return { store, calls, signals, announced, ids, service, storage };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));
let app: ReturnType<typeof setUp>;
beforeEach(() => {
  app = setUp();
});

describe('songs', () => {
  test('added, removed and put back', () => {
    const { store, ids } = app;
    const [song] = harbourSongs as [Song];
    store.addSong(song);
    expect(store.get().notice?.text).toBe('Added “Harbour Lights 1”');
    store.removeSong(song);
    expect(store.get().notice?.text).toBe('Removed “Harbour Lights 1”');
    expect(ids()).toEqual([]);
    store.undo();
    expect(ids()).toEqual(['harbour1']);
    expect(store.get().notice?.undo).toBeUndefined();
  });

  test('kept for next time', () => {
    app.store.addSong(harbourSongs[0] as Song);
    const next = createPicksStore(app.service, app.storage, () => {});
    expect(next.get().picks.items).toHaveLength(1);
  });
});

describe('adding an album', () => {
  test('waits for its songs, then adds them all', async () => {
    const { store, calls, announced, ids } = app;
    store.addAlbum(harbour);
    expect(store.get().adding.has('harbour')).toBe(true);
    expect(announced).toEqual(['Adding Harbour Lights…']);
    expect(ids()).toEqual([]);

    calls.get('harbour')?.reply(harbourSongs);
    await settle();
    expect(store.get().adding.size).toBe(0);
    expect(ids()).toEqual(['harbour1', 'harbour2', 'harbour3']);
    expect(store.get().notice?.text).toBe('Added “Harbour Lights”');
  });

  test('pressing twice asks once', () => {
    app.store.addAlbum(harbour);
    app.store.addAlbum(harbour);
    expect(app.signals).toHaveLength(1);
  });

  test('gives its songs its ID, which Apple can leave out', async () => {
    app.store.addAlbum(harbour);
    app.calls.get('harbour')?.reply([makeSong({ id: 'x' })]);
    await settle();
    expect(app.store.get().picks.items[0]?.song).toMatchObject({
      albumId: 'harbour',
      albumTitle: 'Harbour Lights',
    });
  });

  test('stopping adds nothing, even if the songs still arrive', async () => {
    const { store, calls, signals, ids } = app;
    store.addAlbum(harbour);
    store.stopAdding(harbour.id);
    expect(signals[0]?.aborted).toBe(true);
    calls.get('harbour')?.reply(harbourSongs);
    await settle();
    expect(ids()).toEqual([]);
    expect(store.get().adding.size).toBe(0);
    expect(store.get().failures.size).toBe(0);
  });

  test('a reply to a stopped request does not end the one after it', async () => {
    const { store, calls, ids } = app;
    store.addAlbum(harbour);
    const old = calls.get('harbour');
    store.stopAdding(harbour.id);
    store.addAlbum(harbour);
    old?.fail(new Error('aborted'));
    await settle();
    expect(store.get().adding.has('harbour')).toBe(true);
    calls.get('harbour')?.reply(harbourSongs);
    await settle();
    expect(ids()).toHaveLength(3);
  });

  test('several at once are independent', async () => {
    const { store, calls, ids } = app;
    store.addAlbum(harbour);
    store.addAlbum(night);
    calls.get('night')?.reply(nightSongs);
    await settle();
    expect(ids()).toEqual(['night1', 'night2']);
    expect([...store.get().adding.keys()]).toEqual(['harbour']);
  });

  test('undoing puts back only what the last change did', async () => {
    const { store, calls, ids } = app;
    store.addAlbum(harbour);
    store.addSong(nightSongs[0] as Song);
    calls.get('harbour')?.reply(harbourSongs);
    await settle();
    store.undo();
    expect(ids()).toEqual(['night1']);
  });
});

test('adding an album from its own screen ends an earlier wait for it', async () => {
  const { store, calls } = app;
  store.addAlbum(harbour);
  store.addAlbumSongs(harbour, harbourSongs);
  expect(store.get().adding.size).toBe(0);
  store.removeAlbum(harbour);
  calls.get('harbour')?.reply(harbourSongs);
  await settle();
  expect(app.ids()).toEqual([]);
});

describe('when an album cannot be added', () => {
  const offline = new MusicServiceError({ kind: 'offline' });

  test('says so beside it, and clears that when tried again', async () => {
    const { store, calls, announced } = app;
    store.showAlbum(harbour.id);
    store.addAlbum(harbour);
    calls.get('harbour')?.fail(offline);
    await settle();
    expect(store.get().failures.get('harbour')).toMatchObject({
      reason: { kind: 'offline' },
      away: false,
    });
    expect(announced.at(-1)).toBe(
      'Harbour Lights not added. You seem to be offline.',
    );
    store.addAlbum(harbour);
    expect(store.get().failures.size).toBe(0);
  });

  test('says so elsewhere once the album is off the screen', async () => {
    const { store, calls } = app;
    const hide = store.showAlbum(harbour.id);
    store.addAlbum(harbour);
    hide();
    calls.get('harbour')?.fail(offline);
    await settle();
    expect(store.get().failures.get('harbour')?.away).toBe(true);
    store.leaveScreen();
    expect(store.get().failures.size).toBe(0);
  });

  test('treats an album with no songs as a failure', async () => {
    const { store, calls } = app;
    store.addAlbum(harbour);
    calls.get('harbour')?.reply([]);
    await settle();
    expect(store.get().failures.get('harbour')?.reason.kind).toBe('no-songs');
  });
});

describe('removing', () => {
  test("an album's worth, and nothing else", () => {
    const { store, ids } = app;
    store.addAlbumSongs(harbour, harbourSongs);
    store.addSong(nightSongs[0] as Song);
    store.removeAlbum(harbour);
    expect(ids()).toEqual(['night1']);
    expect(store.get().notice?.text).toBe('Removed “Harbour Lights”');
  });

  test('everything, stopping albums still loading, and undoing it', async () => {
    const { store, calls, ids } = app;
    store.addAlbumSongs(harbour, harbourSongs);
    store.addAlbum(night);
    store.clear();
    calls.get('night')?.reply(nightSongs);
    await settle();
    expect(ids()).toEqual([]);
    expect(store.get().notice?.text).toBe('Cleared 3 songs');
    store.undo();
    expect(ids()).toEqual(['harbour1', 'harbour2', 'harbour3']);
    expect(store.get().adding.size).toBe(0);
  });

  test('the message goes when she changes screen', () => {
    app.store.addSong(harbourSongs[0] as Song);
    app.store.leaveScreen();
    expect(app.store.get().notice).toBeUndefined();
  });
});

test('picks up changes made in another tab', () => {
  const { store, service, storage, ids } = app;
  const otherTab = createPicksStore(service, storage, () => {});
  otherTab.addSong(harbourSongs[0] as Song);
  store.reload();
  expect(ids()).toEqual(['harbour1']);
});
