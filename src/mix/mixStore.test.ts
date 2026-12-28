import { beforeEach, describe, expect, test } from 'vitest';
import { type MusicFailure, MusicServiceError } from '../music/errors.ts';
import { createFakeMusicService, makeSong } from '../music/fake.ts';
import type { RequestOptions } from '../music/service.ts';
import type {
  Album,
  NewPlaylist,
  PlaylistSongs,
  SavedPlaylist,
  Song,
} from '../music/types.ts';
import { createPicksStore } from '../picks/picksStore.ts';
import { createRandom } from '../shuffle/random.ts';
import { createMixStore } from './mixStore.ts';

const harbour: Album = { id: 'h', title: 'Harbour Lights', artist: 'Kites' };
const night: Album = { id: 'n', title: 'Night Bus', artist: 'Oslo' };
const onAlbum = (album: Album, count: number): Song[] =>
  Array.from({ length: count }, (_, index) =>
    makeSong({
      id: `${album.id}${index + 1}`,
      title: `${album.title} ${index + 1}`,
      albumId: album.id,
      albumTitle: album.title,
    }),
  );
const harbourSongs = onAlbum(harbour, 8);
const nightSongs = onAlbum(night, 3);

const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Like opening the app: `items` is what the browser has stored. */
function open(items = new Map<string, string>()) {
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  const searches: {
    songs: readonly Song[];
    max: number;
    signal: AbortSignal | undefined;
    reply(found: Song[]): Promise<unknown>;
    fail(failure: MusicFailure): Promise<unknown>;
  }[] = [];
  const saves: {
    playlist: NewPlaylist;
    reply(saved: SavedPlaylist): void;
    fail(failure: MusicFailure): void;
  }[] = [];
  let sendAlbum: (songs: Song[]) => void = () => {};
  let sendPlaylist: (songs: Song[]) => void = () => {};
  let failAlbum: (error: unknown) => void = () => {};
  const service = {
    ...createFakeMusicService(),
    getPlaylistSongs: () =>
      new Promise<PlaylistSongs>((resolve) => {
        sendPlaylist = (songs) => resolve({ songs, unavailable: [] });
      }),
    getAlbumSongs: () =>
      new Promise<Song[]>((resolve, reject) => {
        sendAlbum = resolve;
        failAlbum = reject;
      }),
    getRelatedSongs: (
      songs: readonly Song[],
      max: number,
      _random: unknown,
      { signal }: RequestOptions = {},
    ) =>
      new Promise<Song[]>((resolve, reject) => {
        searches.push({
          songs,
          max,
          signal,
          reply(found) {
            resolve(found);
            return settle();
          },
          fail(failure) {
            reject(new MusicServiceError(failure));
            return settle();
          },
        });
      }),
    createPlaylist: (playlist: NewPlaylist) =>
      new Promise<SavedPlaylist>((reply, reject) => {
        const fail = (failure: MusicFailure) =>
          reject(new MusicServiceError(failure));
        saves.push({ playlist, reply, fail });
      }),
  };
  const announced: string[] = [];
  const announce = (text: string) => void announced.push(text);
  const picks = createPicksStore(service, storage, announce);
  let savedShown = 0;
  const lateSaves: string[] = [];
  const mix = createMixStore(service, picks, {
    storage,
    announce,
    onSaved: () => savedShown++,
    onLateSave: (name) => void lateSaves.push(name),
    random: createRandom(1),
    today: () => new Date(2026, 11, 27),
  });
  return {
    items,
    saves,
    searches,
    announced,
    picks,
    mix,
    lateSaves,
    savedShown: () => savedShown,
    order: () => mix.get().mix?.songs.map(({ id }) => id),
    messages: () =>
      mix
        .get()
        .missing.filter(({ state }) => state !== 'none')
        .map(({ id, state }) => `${id} ${state}`),
    async sendAlbum(songs: Song[]) {
      sendAlbum(songs);
      await settle();
    },
    async sendPlaylist(songs: Song[]) {
      sendPlaylist(songs);
      await settle();
    },
    async failAlbum() {
      failAlbum(new MusicServiceError({ kind: 'offline' }));
      await settle();
    },
    /** One that works also moves on to Saved. */
    async save(outcome?: MusicFailure) {
      mix.save();
      const latest = saves.at(-1);
      if (outcome) latest?.fail(outcome);
      else {
        const name = latest?.playlist.name ?? '';
        latest?.reply({ id: 'p', name });
      }
      await settle();
      if (!outcome) mix.close();
    },
  };
}

let app: ReturnType<typeof open>;
beforeEach(() => {
  app = open();
  app.picks.addAlbumSongs(harbour, harbourSongs);
});

describe('opening Shuffle', () => {
  test('makes a mix of every pick, and keeps it for next time', () => {
    app.mix.open();
    const order = app.order();
    expect([...(order ?? [])].sort()).toEqual(harbourSongs.map(({ id }) => id));
    app.mix.close();
    app.mix.open();
    expect(app.order()).toEqual(order);
  });

  test('makes a new one after a change to her picks', () => {
    app.mix.open();
    app.mix.close();
    app.picks.removeSong(harbourSongs[0] as Song);
    app.mix.open();
    expect(app.order()).toHaveLength(7);
  });

  test('does nothing without picks', () => {
    app.picks.clear();
    app.mix.open();
    expect(app.mix.get().mix).toBeUndefined();
  });

  test('gives the kept order, name and groups after a reload', () => {
    app.mix.shuffle();
    app.mix.setName('For the car');
    const next = open(app.items);
    next.mix.open();
    expect(next.mix.get().mix).toEqual(app.mix.get().mix);
    expect(next.mix.get().name).toBe('For the car');
    next.mix.shuffle();
    expect(next.mix.get().name).toBe('For the car');
  });

  test.each([
    '{"version":1,"mix"',
    '{"version":1,"mix":{"songs":[{}]},"usedNames":[]}',
    '{"version":1,"usedNames":[],"mix":{"songs":[],"albums":[[4]],"duplicates":[],"from":[],"missing":[],"name":"","isNameTyped":false}}',
    'null',
  ])('ignores damaged data: %s', (text) => {
    const next = open(new Map([['playlister:mix:apple', text]]));
    expect(next.mix.get().mix).toBeUndefined();
    next.picks.addAlbumSongs(harbour, harbourSongs);
    next.mix.open();
    expect(next.order()).toHaveLength(8);
  });

  test('works when storage throws', () => {
    const service = createFakeMusicService();
    const blocked = () => {
      throw new Error('blocked');
    };
    const storage = {
      getItem: blocked,
      setItem: blocked,
      removeItem: blocked,
    };
    const mix = createMixStore(service, app.picks, {
      storage,
      announce: () => {},
      onSaved: () => {},
      onLateSave: () => {},
    });
    mix.open();
    expect(mix.get().mix?.songs).toHaveLength(8);
  });
});

describe('shuffling again', () => {
  test('changes the order, and keeps her picks and the name she typed', () => {
    app.mix.open();
    const order = app.order();
    app.mix.setName('For the car');
    app.mix.shuffle();
    expect(app.order()).not.toEqual(order);
    expect(app.order()).toHaveLength(8);
    expect(app.picks.get().picks.items).toHaveLength(8);
    expect(app.mix.get().name).toBe('For the car');
  });

  test('lists the repeats left out', () => {
    const copy = makeSong({ id: 'copy', title: 'Harbour Lights 1' });
    app.picks.addSong(copy);
    app.mix.open();
    expect(app.mix.get().mix?.duplicates).toEqual([
      { song: copy, duplicateOf: { ...harbourSongs[0] } },
    ]);
  });
});

describe('saving', () => {
  test('sends the order shown, then keeps it as the last save', async () => {
    app.mix.open();
    const order = app.order();
    await app.save();
    expect(app.saves[0]?.playlist.name).toBe('27 Dec shuffle');
    expect(app.saves[0]?.playlist.songs.map(({ id }) => id)).toEqual(order);
    expect(app.savedShown()).toBe(1);
    const { lastSave } = open(app.items).mix.get();
    expect(lastSave).toMatchObject({
      name: '27 Dec shuffle',
    });
    expect(lastSave?.songs.map(({ id }) => id)).toEqual(order);
  });

  test('pressing twice makes one playlist', async () => {
    app.mix.open();
    app.mix.save();
    app.mix.save();
    await app.save();
    expect(app.saves).toHaveLength(1);
    expect(app.savedShown()).toBe(1);
  });

  test('a second press after it saved, but before Saved is shown, is ignored', async () => {
    app.mix.open();
    app.mix.save();
    app.saves[0]?.reply({ id: 'p', name: '' });
    await settle();
    app.mix.save();
    expect(app.saves).toHaveLength(1);
    app.mix.close();
    app.mix.open();
    expect(app.mix.get().isSaving).toBe(false);
  });

  test('needs a name', () => {
    app.mix.open();
    app.mix.setName('  ');
    app.mix.save();
    expect(app.saves).toHaveLength(0);
  });

  test('the mix and name cannot change while saving', () => {
    app.mix.open();
    const { mix, name } = app.mix.get();
    app.mix.save();
    app.mix.shuffle();
    app.mix.setName('Other');
    expect(app.mix.get()).toMatchObject({ mix, name });
  });

  test('gives the next save another name, typed or not', async () => {
    app.mix.open();
    await app.save();
    app.mix.shuffle();
    expect(app.mix.get().name).toBe('27 Dec shuffle 2');
    app.mix.setName('For the car');
    await app.save();
    app.mix.shuffle();
    expect(app.mix.get().name).toBe('For the car 2');
  });

  test('a failure keeps the mix and name, and trying again clears it', async () => {
    app.mix.open();
    app.mix.setName('For the car');
    const order = app.order();
    await app.save({ kind: 'offline' });
    expect(app.mix.get()).toMatchObject({
      failure: { kind: 'offline' },
      isSaving: false,
      name: 'For the car',
    });
    expect(app.order()).toEqual(order);
    expect(app.saves).toHaveLength(1); // Never retried by itself.
    app.mix.save();
    expect(app.mix.get().failure).toBeUndefined();
    expect(app.saves).toHaveLength(2);
  });

  test('part of a playlist gives the box a new name, and is remembered', async () => {
    app.mix.open();
    const { songs } = app.mix.get().mix ?? { songs: [] };
    await app.save({
      kind: 'partial-save',
      playlist: { id: 'p', name: '27 Dec shuffle' },
      saved: songs.slice(0, 5),
      unsaved: songs.slice(5),
    });
    const expected = {
      failure: {
        kind: 'partial-save',
        name: '27 Dec shuffle',
        nextName: '27 Dec shuffle 2',
        saved: 5,
        total: 8,
      },
      name: '27 Dec shuffle 2',
    };
    expect(app.mix.get()).toMatchObject(expected);
    app.mix.shuffle();
    expect(app.mix.get()).toMatchObject(expected);
    expect(open(app.items).mix.get()).toMatchObject(expected);
  });

  test('an unconfirmed save is remembered, and its name counts as used', async () => {
    app.mix.open();
    await app.save({ kind: 'save-unconfirmed' });
    expect(app.mix.get().name).toBe('27 Dec shuffle');
    const next = open(app.items);
    expect(next.mix.get().failure).toEqual({
      kind: 'save-unconfirmed',
      name: '27 Dec shuffle',
    });
    next.mix.shuffle();
    expect(next.mix.get().name).toBe('27 Dec shuffle 2');
    expect(next.mix.get().failure).toBeDefined();
  });

  // A browser cancels the request as the page closes, so this is also how a
  // page closed mid-save can end.
  test('an unconfirmed save is news on every visit, until dismissed', async () => {
    app.mix.open();
    await app.save({ kind: 'save-unconfirmed' });
    const next = open(app.items);
    expect(next.mix.get().hasNews).toBe(true);
    next.mix.dismissNews();
    expect(open(app.items).mix.get()).toMatchObject({
      hasNews: false,
      failure: undefined,
    });
  });

  test('other failures are not kept once she shuffles or reloads', async () => {
    app.mix.open();
    await app.save({ kind: 'offline' });
    expect(open(app.items).mix.get().failure).toBeUndefined();
    app.mix.shuffle();
    expect(app.mix.get().failure).toBeUndefined();
  });

  test('a failure she missed is shown on Shuffle, so is no longer news', async () => {
    app.mix.open();
    app.mix.save();
    app.mix.close();
    await app.save({ kind: 'offline' });
    expect(app.mix.get().hasNews).toBe(true);
    app.mix.open();
    expect(app.mix.get()).toMatchObject({
      hasNews: false,
      failure: { kind: 'offline' },
    });
  });

  test('shuffling after a failure she missed does not announce an older save', async () => {
    app.mix.open();
    await app.save();
    app.mix.open();
    app.mix.save();
    app.mix.close();
    await app.save({ kind: 'offline' });
    app.mix.shuffle();
    app.mix.open();
    expect(app.mix.get()).toMatchObject({ failure: undefined, hasNews: false });
  });

  test('an outcome is not lost if she has gone to another screen', async () => {
    app.mix.open();
    app.mix.save();
    app.mix.close();
    await app.save();
    expect(app.savedShown()).toBe(0);
    expect(app.mix.get().hasNews).toBe(true);
    app.mix.open();
    expect(app.mix.get().hasNews).toBe(true); // Saved has it, not Shuffle.
    app.mix.dismissNews();
    expect(app.mix.get().hasNews).toBe(false);
  });
});

describe('closing the page during a save', () => {
  function closeDuringSave() {
    app.mix.open();
    app.mix.save();
    return open(app.items);
  }

  test('is noticed next time, and stays until dismissed', () => {
    const next = closeDuringSave();
    expect(next.mix.get().interrupted).toBe('27 Dec shuffle');
    expect(open(app.items).mix.get().interrupted).toBeDefined();
    next.mix.shuffle();
    expect(next.mix.get().name).toBe('27 Dec shuffle 2');
    next.mix.dismissInterrupted();
    expect(open(app.items).mix.get().interrupted).toBeUndefined();
  });

  test('is still noticed after another save fails, but not one that works', async () => {
    const next = closeDuringSave();
    next.mix.open();
    await next.save({ kind: 'offline' });
    expect(next.mix.get().interrupted).toBe('27 Dec shuffle');
    expect(open(app.items).mix.get().interrupted).toBe('27 Dec shuffle');
    await next.save();
    expect(next.mix.get().interrupted).toBeUndefined();
    expect(open(app.items).mix.get().interrupted).toBeUndefined();
  });

  test('says nothing if the save had settled', async () => {
    app.mix.open();
    await app.save({ kind: 'offline' });
    expect(open(app.items).mix.get().interrupted).toBeUndefined();
  });

  test('stops being noticed when another tab finishes that save', async () => {
    const next = closeDuringSave();
    await app.save();
    next.mix.recheckInterrupted();
    expect(next.mix.get().interrupted).toBeUndefined();
    // Nor does it undo what the other tab stored.
    expect(open(app.items).mix.get().lastSave).toBeDefined();
  });
});

describe('signing out during a save', () => {
  function signOutAndIn() {
    app.mix.open();
    app.mix.setName('First');
    app.mix.save();
    app.mix.stop();
    const next = open(app.items);
    next.mix.shuffle();
    next.mix.open();
    next.mix.setName('Second');
    return next;
  }

  test('keeps the newer mix when the old save works', async () => {
    const next = signOutAndIn();
    await app.save();
    expect(app.savedShown()).toBe(0);
    expect(app.lateSaves).toEqual(['First']);
    next.mix.confirmInterrupted('First');
    expect(next.mix.get().interrupted).toBeUndefined();

    const reopened = open(app.items).mix.get();
    expect(reopened.mix).toEqual(next.mix.get().mix);
    expect(reopened).toMatchObject({ name: 'Second', interrupted: undefined });
    expect(reopened.usedNames).toContain('First');
  });

  test('still sends her to look when the old save fails', async () => {
    const next = signOutAndIn();
    await app.save({ kind: 'save-unconfirmed' });
    expect(app.lateSaves).toEqual([]);
    const reopened = open(app.items).mix.get();
    expect(reopened.mix).toEqual(next.mix.get().mix);
    expect(reopened).toMatchObject({ name: 'Second', interrupted: 'First' });
  });

  test('does not hide that the newer save was cut short', async () => {
    const next = signOutAndIn();
    next.mix.save();
    await app.save();
    expect(open(app.items).mix.get().interrupted).toBe('Second');
  });

  test('a newer save that fails does not bring back the settled one', async () => {
    const next = signOutAndIn();
    next.mix.save();
    await app.save();
    next.mix.confirmInterrupted('First');
    await next.save({ kind: 'offline' });
    expect(open(app.items).mix.get().interrupted).toBeUndefined();
  });

  test('later changes to the old picks store nothing', () => {
    const next = signOutAndIn();
    app.picks.clear();
    expect(open(app.items).mix.get().mix).toEqual(next.mix.get().mix);
  });
});

describe('an album still loading when she shuffles', () => {
  beforeEach(() => {
    app.picks.addAlbum(night);
    app.mix.shuffle();
    app.mix.open();
  });

  test('is named, never changes the mix, and is in the next one', async () => {
    const order = app.order();
    expect(app.messages()).toEqual(['n loading']);
    await app.sendAlbum(nightSongs);
    expect(app.messages()).toEqual(['n arrived']);
    expect(app.order()).toEqual(order);
    app.mix.shuffle();
    expect(app.order()).toHaveLength(11);
    expect(app.messages()).toEqual([]);
  });

  test('arriving late does not count as changing her picks', async () => {
    const order = app.order();
    app.mix.close();
    await app.sendAlbum(nightSongs);
    const next = open(app.items);
    next.mix.open();
    expect(next.order()).toEqual(order);
    expect(next.messages()).toEqual(['n arrived']);
  });

  test('a reload stops it, so nothing is said', () => {
    expect(open(app.items).messages()).toEqual([]);
  });

  test('failing leaves it to the other message, until tried again', async () => {
    await app.failAlbum();
    expect(app.messages()).toEqual([]);
    app.picks.addAlbum(night);
    expect(app.messages()).toEqual(['n loading']);
  });

  test('undoing it says nothing', async () => {
    await app.sendAlbum(nightSongs);
    app.picks.undo();
    expect(app.messages()).toEqual([]);
  });

  test('arriving during a save waits for the save', async () => {
    app.mix.save();
    await app.sendAlbum(nightSongs);
    expect(app.messages()).toEqual(['n loading']);
    await app.save({ kind: 'offline' });
    expect(app.messages()).toEqual(['n arrived']);
  });
});

test('a playlist still loading when she shuffles is treated the same', async () => {
  app.picks.addPlaylist({ id: 'r', name: 'Road trip' });
  app.mix.shuffle();
  app.mix.open();
  expect(app.mix.get().missing).toMatchObject([
    { title: 'Road trip', isPlaylist: true, state: 'loading' },
  ]);
  const order = app.order();
  app.mix.close();
  // One of its songs was in the mix already.
  await app.sendPlaylist([...nightSongs, harbourSongs[0] as Song]);
  expect(app.messages()).toEqual(['r arrived']);
  const next = open(app.items);
  next.mix.open();
  expect(next.order()).toEqual(order);
  expect(next.messages()).toEqual(['r arrived']);
  next.mix.shuffle();
  expect(next.order()).toHaveLength(11);
  expect(next.messages()).toEqual([]);
});

test('an album added after the mix was made is a change to her picks', async () => {
  app.mix.open();
  app.mix.close();
  app.picks.addAlbum(night);
  await app.sendAlbum(nightSongs);
  app.mix.open();
  expect(app.order()).toHaveLength(11);
});

test('starting over forgets the mix and last save, and Undo brings picks back', async () => {
  app.mix.open();
  app.mix.setName('For the car');
  await app.save();
  app.mix.startOver();
  expect(app.mix.get()).toMatchObject({ mix: undefined, lastSave: undefined });
  expect(app.picks.get().picks.items).toHaveLength(0);

  app.picks.leaveScreen();
  expect(app.picks.get().notice?.text).toBe('Cleared 8 songs');
  app.picks.undo();
  expect(app.picks.get().picks.items).toHaveLength(8);
  app.mix.open();
  expect(app.mix.get().name).toBe('27 Dec shuffle');
});

test('the message after starting over lasts for one screen only', () => {
  app.mix.open();
  app.mix.startOver();
  app.picks.leaveScreen();
  app.picks.leaveScreen();
  expect(app.picks.get().notice).toBeUndefined();
});

describe('leaving out live recordings and covers', () => {
  const concert = makeSong({ id: 'live', title: 'Encore (Live)' });
  const cover = makeSong({ id: 'cover', title: 'Encore (Cover Version)' });
  beforeEach(() => {
    app.picks.addSong(concert);
    app.picks.addSong(cover);
    app.mix.open();
  });

  test('both start off, and each takes out its own songs', async () => {
    expect(app.mix.get().leaveOut).toEqual({ live: false, covers: false });
    expect(app.order()).toHaveLength(10);
    app.mix.setLeaveOut('live', true);
    expect(app.order()).not.toContain('live');
    expect(app.order()).toContain('cover');
    app.mix.setLeaveOut('covers', true);
    await app.save();
    const saved = app.saves[0]?.playlist.songs.map(({ id }) => id);
    expect(saved?.sort()).toEqual(harbourSongs.map(({ id }) => id));
  });

  test('turning it off brings them back, and her picks never change', () => {
    const { picks } = app.picks.get();
    app.mix.setLeaveOut('live', true);
    expect(app.picks.get().picks).toBe(picks);
    app.mix.setLeaveOut('live', false);
    expect(app.order()).toContain('live');
    expect(app.order()).toHaveLength(10);
  });

  test('keeps the order when it would have the same songs', () => {
    app.picks.removeSong(concert);
    app.mix.shuffle();
    const order = app.order();
    app.mix.setLeaveOut('live', true);
    expect(app.order()).toEqual(order);
    app.mix.setLeaveOut('live', false);
    expect(app.order()).toEqual(order);
  });

  test('keeps a name she typed, and picks up music that has arrived', async () => {
    app.mix.setName('For the car');
    app.picks.addAlbum(night);
    await app.sendAlbum(nightSongs);
    expect(app.messages()).toEqual(['n arrived']);
    app.mix.setLeaveOut('live', true);
    expect(app.mix.get().name).toBe('For the car');
    expect(app.order()).toHaveLength(12);
    expect(app.messages()).toEqual([]);
  });

  test('is remembered after a reload, starting over and signing out', () => {
    app.mix.setLeaveOut('live', true);
    const order = app.order();
    const next = open(app.items);
    next.mix.open();
    expect(next.order()).toEqual(order);
    next.mix.startOver();
    next.mix.stop();
    const { leaveOut } = open(app.items).mix.get();
    expect(leaveOut).toEqual({ live: true, covers: false });
  });

  test('damaged choices leave nothing out', () => {
    app.items.set('playlister:leave-out:apple', '{"live":"yes"}');
    const { leaveOut } = open(app.items).mix.get();
    expect(leaveOut).toEqual({ live: false, covers: false });
  });

  test('a mix stored before there were choices is kept', () => {
    // Not the seed's first order, which a new store would make again.
    app.mix.shuffle();
    const key = 'playlister:mix:apple';
    const stored = JSON.parse(app.items.get(key) ?? '');
    for (const name of ['live', 'covers', 'leaveOut']) delete stored.mix[name];
    app.items.set(key, JSON.stringify(stored));
    const next = open(app.items);
    next.mix.open();
    expect(next.order()).toEqual(app.order());
  });

  test('an earlier mix made with other choices is not kept', () => {
    const earlier = app.items.get('playlister:mix:apple') ?? '';
    app.mix.setLeaveOut('live', true);
    app.items.set('playlister:mix:apple', earlier);
    const next = open(app.items);
    next.mix.open();
    expect(next.order()).not.toContain('live');
  });

  test('does nothing while saving', () => {
    app.mix.save();
    app.mix.setLeaveOut('live', true);
    expect(app.mix.get().leaveOut.live).toBe(false);
    expect(app.order()).toHaveLength(10);
  });

  describe('with too few songs left', () => {
    beforeEach(() => {
      app.picks.clear();
      app.picks.addSong(concert);
      app.mix.shuffle();
      app.mix.setName('For the car');
      app.mix.setLeaveOut('live', true);
    });

    test('there is nothing to save, and a reload keeps it that way', () => {
      expect(app.order()).toEqual([]);
      app.mix.save();
      expect(app.saves).toHaveLength(0);
      const next = open(app.items);
      expect(next.order()).toEqual([]);
      next.mix.setLeaveOut('live', false);
      expect(next.order()).toEqual(['live']);
      expect(next.mix.get().name).toBe('For the car');
    });

    test('music that arrives goes straight in', async () => {
      app.picks.addAlbum(night);
      expect(app.messages()).toEqual(['n loading']);
      await app.sendAlbum(nightSongs);
      expect(app.order()).toHaveLength(3);
      expect(app.messages()).toEqual([]);
      expect(app.announced.at(-1)).toBe('Shuffled again, 3 songs.');
    });

    test('music that arrived on another screen is in it on return', async () => {
      app.picks.addAlbum(night);
      app.mix.close();
      await app.sendAlbum(nightSongs);
      app.mix.open();
      expect(app.order()).toHaveLength(3);
    });
  });
});

describe('choosing how to shuffle', () => {
  /** Whether any two songs from one album are side by side. */
  const hasNeighbours = (songs: readonly Song[] = []) =>
    songs.some(({ albumId }, index) => albumId === songs[index + 1]?.albumId);
  beforeEach(() => {
    const kiln = { ...harbour, id: 'k', title: 'Kiln' };
    app.picks.addAlbumSongs(night, onAlbum(night, 4));
    app.picks.addAlbumSongs(kiln, onAlbum(kiln, 4));
    app.mix.open();
  });

  /** Shuffles many times, because a random order can have no neighbours. */
  function everHasNeighbours() {
    return Array.from({ length: 30 }, () => {
      app.mix.shuffle();
      return hasNeighbours(app.mix.get().mix?.songs);
    }).includes(true);
  }

  test('starts spread out', () => {
    expect(app.mix.get().method).toBe('spread');
    expect(app.mix.get().mix?.method).toBe('spread');
    expect(everHasNeighbours()).toBe(false);
  });

  test('each change gives a new order of the same songs, with her name', () => {
    app.mix.setName('For the car');
    for (const method of ['random', 'spread'] as const) {
      const before = app.order() ?? [];
      app.mix.setMethod(method);
      expect(app.mix.get().method).toBe(method);
      expect(app.mix.get().mix?.method).toBe(method);
      expect(app.order()).not.toEqual(before);
      expect(app.order()?.toSorted()).toEqual(before.toSorted());
      expect(app.mix.get().name).toBe('For the car');
    }
  });

  test('choosing the one in use keeps the order', () => {
    const before = app.order();
    app.mix.setMethod('spread');
    expect(app.order()).toEqual(before);
  });

  test('is used by later shuffles', () => {
    app.mix.setMethod('random');
    expect(everHasNeighbours()).toBe(true);
  });

  test('leaving nothing more out keeps a completely random order', () => {
    app.mix.setMethod('random');
    const before = app.order();
    app.mix.setLeaveOut('covers', true);
    expect(app.order()).toEqual(before);
    expect(app.mix.get().mix?.method).toBe('random');
  });

  test('is used for a playlist, and going back gives an order made that way', () => {
    const goBack = app.mix.startFresh();
    expect(app.mix.get().mix?.method).toBe('spread');
    app.mix.setMethod('random');
    app.mix.startFresh();
    expect(app.mix.get().mix?.method).toBe('random');
    goBack();
    app.mix.open();
    expect(app.mix.get().mix?.method).toBe('random');
  });

  test('is remembered with its order after a reload, and after starting over', () => {
    app.mix.setMethod('random');
    const again = open(app.items);
    again.mix.open();
    expect(again.mix.get().method).toBe('random');
    expect(again.order()).toEqual(app.order());
    app.mix.startOver();
    expect(open(app.items).mix.get().method).toBe('random');
  });

  test('a damaged choice is the default', () => {
    app.items.set('playlister:shuffle-method:apple', 'sideways');
    expect(open(app.items).mix.get().method).toBe('spread');
  });

  test('a mix stored before there was a choice is kept, as the default', () => {
    // Not the seed's first order, which a new store would make again.
    app.mix.shuffle();
    app.mix.setLeaveOut('live', true);
    const key = 'playlister:mix:apple';
    const stored = JSON.parse(app.items.get(key) ?? '');
    delete stored.mix.method;
    app.items.set(key, JSON.stringify(stored));
    app.items.delete('playlister:shuffle-method:apple');
    const next = open(app.items);
    next.mix.open();
    expect(next.order()).toEqual(app.order());
    expect(next.mix.get().mix?.method).toBe('spread');
    expect(next.mix.get().leaveOut.live).toBe(true);
  });

  test('does nothing while saving, so the order saved is the order shown', async () => {
    const before = app.order();
    app.mix.save();
    app.mix.setMethod('random');
    expect(app.mix.get().method).toBe('spread');
    expect(app.order()).toEqual(before);
    expect(app.saves[0]?.playlist.songs.map(({ id }) => id)).toEqual(before);
    expect(open(app.items).mix.get().method).toBe('spread');
  });
});

describe('starting fresh with other picks', () => {
  const roadTrip = { id: 'r', name: 'Road trip' };
  /** As reshuffling a playlist does. */
  function startFresh() {
    app.picks.replaceAll(roadTrip, nightSongs, () => {});
    return app.mix.startFresh();
  }

  test('makes a mix with a new name, even if she typed the last one', () => {
    app.mix.open();
    app.mix.setName('For the car');
    app.mix.close();
    startFresh();
    const order = app.order();
    expect([...(order ?? [])].sort()).toEqual(['n1', 'n2', 'n3']);
    expect(app.mix.get()).toMatchObject({
      name: 'Road trip 27 Dec',
      isNameTyped: false,
    });
    app.mix.open();
    expect(app.order()).toEqual(order);
  });

  test('gives another order than the playlist has, even for two songs', () => {
    const pair = nightSongs.slice(0, 2);
    app.picks.replaceAll(roadTrip, [...pair].reverse(), () => {});
    app.mix.startFresh();
    expect(app.order()).toEqual(['n1', 'n2']);
    app.picks.replaceAll(roadTrip, pair, () => {});
    app.mix.startFresh();
    expect(app.order()).toEqual(['n2', 'n1']);
  });

  test('can go back to the earlier mix and name, even after shuffling again', () => {
    app.mix.open();
    app.mix.setName('For the car');
    const order = app.order();
    app.mix.close();
    const goBack = startFresh();
    app.mix.open();
    app.mix.shuffle();
    app.mix.setName('Other');
    app.picks.undo();
    goBack();
    app.mix.close();
    expect(app.order()).toEqual(order);
    const reopened = open(app.items);
    expect(reopened.mix.get()).toMatchObject({
      name: 'For the car',
      isNameTyped: true,
    });
    reopened.mix.open();
    expect(reopened.order()).toEqual(order);
  });

  test('leaves out what she chose', () => {
    app.mix.setLeaveOut('live', true);
    const songs = [...nightSongs, makeSong({ id: 'gig', title: 'Gig (Live)' })];
    app.picks.replaceAll(roadTrip, songs, () => {});
    app.mix.startFresh();
    expect(app.order()?.sort()).toEqual(['n1', 'n2', 'n3']);
  });

  test('going back makes a new order if she has changed what to leave out', () => {
    app.picks.addSong(makeSong({ id: 'live', title: 'Encore (Live)' }));
    app.mix.open();
    app.mix.setName('For the car');
    expect(app.order()).toContain('live');
    app.mix.close();
    const goBack = startFresh();
    app.mix.open();
    app.mix.setLeaveOut('live', true);
    app.picks.undo();
    goBack();
    app.mix.close();
    app.mix.open();
    expect(app.order()?.sort()).toEqual(harbourSongs.map(({ id }) => id));
    expect(app.mix.get().name).toBe('For the car');
  });

  test('going back avoids a name used since', async () => {
    app.mix.open();
    app.mix.setName('For the car');
    const goBack = startFresh();
    app.mix.setName('For the car');
    await app.save({ kind: 'save-unconfirmed' });
    goBack();
    expect(app.mix.get().name).toBe('For the car 2');
    expect(app.mix.get().failure?.kind).toBe('save-unconfirmed');
  });

  test('leaves behind advice about finishing another mix, until she goes back', async () => {
    app.mix.open();
    const { songs } = app.mix.get().mix ?? { songs: [] };
    await app.save({
      kind: 'partial-save',
      playlist: { id: 'p', name: '27 Dec shuffle' },
      saved: songs.slice(0, 5),
      unsaved: songs.slice(5),
    });
    const goBack = startFresh();
    expect(app.mix.get().failure).toBeUndefined();
    goBack();
    expect(app.mix.get()).toMatchObject({
      failure: { kind: 'partial-save' },
      name: '27 Dec shuffle 2',
    });
  });

  test('going back to no mix leaves none', () => {
    const goBack = startFresh();
    goBack();
    expect(app.mix.get()).toMatchObject({ mix: undefined, name: '' });
  });
});

describe('turning songs on and off', () => {
  const [one, two] = harbourSongs as [Song, Song];
  const offIds = (mix = app.mix) => [...(mix.get().mix?.off ?? [])].sort();
  const onIds = () => app.mix.get().mix?.on.map(({ id }) => id);

  test('leaves every other song where it was, and can be turned back on', () => {
    app.mix.open();
    const { mix } = app.mix.get();
    app.mix.setOn(one, false);
    expect(app.mix.get().mix?.songs).toBe(mix?.songs);
    expect(offIds()).toEqual(['h1']);
    expect(onIds()).toEqual(app.order()?.filter((id) => id !== 'h1'));
    expect(app.picks.get().picks.items).toHaveLength(8);
    app.mix.setOn(one, true);
    expect(app.mix.get().mix?.on).toBe(mix?.songs);
  });

  test('saves only the songs that are on, in the order shown', async () => {
    app.picks.addAlbumSongs(night, nightSongs);
    app.mix.open();
    app.mix.setOn(one, false);
    app.mix.setOn(nightSongs[0] as Song, false);
    const expected = onIds();
    expect(expected).toHaveLength(9);
    await app.save();
    expect(app.saves[0]?.playlist.songs.map(({ id }) => id)).toEqual(expected);
    const { lastSave, mix } = app.mix.get();
    expect(lastSave?.songs).toBe(mix?.on);
    expect(lastSave?.albums.flat()).toHaveLength(9);
    const stored = open(app.items).mix.get().lastSave;
    expect(stored?.songs.map(({ id }) => id)).toEqual(expected);
    expect(stored?.albums).toEqual(lastSave?.albums);
  });

  test('counts only the songs being saved when part of it fails', async () => {
    app.mix.open();
    app.mix.setOn(one, false);
    const saved = harbourSongs.slice(1, 3);
    await app.save({ kind: 'partial-save', saved } as unknown as MusicFailure);
    expect(app.mix.get().failure).toMatchObject({ saved: 2, total: 7 });
  });

  test('cannot be done during a save, even by undoing a change', async () => {
    app.mix.open();
    app.mix.save();
    app.mix.setOn(one, false);
    app.picks.setOff([two.id], true);
    expect(offIds()).toEqual([]);
    app.saves[0]?.fail({ kind: 'offline' });
    await settle();
    expect(offIds()).toEqual(['h2']);
  });

  test.each<[string, () => void]>([
    ['shuffling again', () => app.mix.shuffle()],
    ['choosing how to shuffle', () => app.mix.setMethod('random')],
    ['leaving songs out', () => app.mix.setLeaveOut('live', true)],
    [
      'adding and removing other picks',
      () => {
        app.mix.close();
        app.picks.addAlbumSongs(night, nightSongs);
        app.picks.removeSong(harbourSongs[7] as Song);
        app.mix.open();
      },
    ],
    [
      'removing it and undoing that',
      () => {
        app.mix.close();
        app.picks.removeSong(one);
        app.picks.undo();
        app.mix.open();
      },
    ],
    [
      'starting over and undoing that',
      () => {
        app.mix.close();
        app.mix.startOver();
        app.picks.undo();
        app.mix.open();
      },
    ],
    [
      'a reload',
      () => {
        app = open(app.items);
        app.mix.open();
      },
    ],
  ])('lasts through %s', (_, change) => {
    app.mix.open();
    app.mix.setOn(one, false);
    app.mix.setOn(two, false);
    change();
    expect(offIds()).toEqual(['h1', 'h2']);
  });

  test('puts songs that are off last in a new order', () => {
    app.mix.open();
    app.mix.setOn(one, false);
    app.mix.shuffle();
    expect(app.order()?.at(-1)).toBe('h1');
  });

  test('a song left out and brought back is still off', () => {
    const concert = makeSong({ id: 'l', title: 'Sara (Live)' });
    app.picks.addSong(concert);
    app.mix.open();
    app.mix.setOn(concert, false);
    app.mix.setLeaveOut('live', true);
    expect(offIds()).toEqual([]);
    app.mix.setLeaveOut('live', false);
    expect(offIds()).toEqual(['l']);
  });

  test.each<[string, () => void]>([
    [
      'removes the song and adds it again',
      () => {
        app.picks.removeSong(one);
        app.picks.addSong(one);
      },
    ],
    [
      'clears her picks',
      () => {
        app.picks.clear();
        app.picks.addAlbumSongs(harbour, harbourSongs);
      },
    ],
    [
      'starts a new mix',
      () => {
        app.mix.startOver();
        app.picks.addAlbumSongs(harbour, harbourSongs);
      },
    ],
  ])('is forgotten when she %s', (_, change) => {
    app.mix.open();
    app.mix.setOn(one, false);
    app.mix.close();
    change();
    app.mix.open();
    expect(app.order()).toHaveLength(8);
    expect(offIds()).toEqual([]);
  });

  test('is forgotten by reshuffling a playlist, until that is undone', () => {
    app.mix.open();
    app.mix.setOn(one, false);
    const { mix } = app.mix.get();
    let goBack = () => {};
    const playlist = { id: 'p', name: 'Road trip' };
    app.picks.replaceAll(playlist, harbourSongs, () => goBack());
    goBack = app.mix.startFresh();
    expect(offIds()).toEqual([]);
    app.mix.setOn(two, false);
    app.picks.undo();
    expect(app.mix.get().mix).toEqual(mix);
    expect(offIds()).toEqual(['h1']);
  });

  test('turns every copy of a song on or off', () => {
    const copy = { ...one, id: 'copy', albumId: 'other' };
    app.picks.addSong(copy);
    app.mix.open();
    app.mix.setOn(one, false);
    app.picks.removeSong(one);
    app.mix.open();
    expect(offIds()).toEqual(['copy']);
  });

  test('with fewer than two on, saves nothing', () => {
    app.mix.open();
    for (const song of harbourSongs.slice(1)) app.mix.setOn(song, false);
    app.mix.save();
    expect(app.saves).toHaveLength(0);
    app.mix.setOn(two, true);
    app.mix.save();
    expect(app.saves[0]?.playlist.songs).toHaveLength(2);
  });

  test('a mix stored before songs could be turned off has them all on', () => {
    app.mix.open();
    const key = 'playlister:mix:apple';
    const data = JSON.parse(app.items.get(key) ?? '');
    delete data.mix.startedOff;
    app.items.set(key, JSON.stringify(data));
    const next = open(app.items);
    next.mix.open();
    expect(next.order()).toEqual(app.order());
    expect(next.mix.get().mix?.on).toHaveLength(8);
  });

  test('a stored mix knows which songs its order was made for', () => {
    app.mix.open();
    app.mix.setOn(one, false);
    app.mix.shuffle();
    app.mix.setOn(one, true);
    expect(open(app.items).mix.get().mix?.startedOff).toEqual(['h1']);
  });
});

describe('mixing in new songs', () => {
  const news = (count: number, from = 1): Song[] =>
    Array.from({ length: count }, (_, index) =>
      makeSong({
        id: `new${from + index}`,
        title: `New ${from + index}`,
        artist: `New Artist ${from + index}`,
        albumId: `album${from + index}`,
      }),
    );
  const hers = () => app.mix.get().mix?.hers.map(({ id }) => id);
  const newIds = () => [...(app.mix.get().mix?.newIds ?? [])].sort();
  const state = () => app.mix.get().newSongs.state;
  const search = (index = -1) => {
    const found = app.searches.at(index);
    if (!found) throw new Error('No search.');
    return found;
  };
  const turnOff = (id: string) => {
    const song = app.mix.get().mix?.songs.find((one) => one.id === id);
    if (!song) throw new Error('No such song.');
    app.mix.setOn(song, false);
  };
  /** Opens Shuffle with the box ticked, and these found. */
  async function withNew(found = news(4)) {
    app.mix.open();
    app.mix.setWantsNew(true);
    await search().reply(found);
  }

  test('is off to begin with, and then never searches', () => {
    app.mix.open();
    app.mix.shuffle();
    expect(app.mix.get().wantsNew).toBe(false);
    expect(app.searches).toHaveLength(0);
    expect(app.mix.get().mix?.newIds.size).toBe(0);
  });

  test('asks about all her songs, then puts what it finds among them', async () => {
    app.mix.open();
    const before = app.order();
    turnOff(before?.[0] ?? '');
    app.mix.setWantsNew(true);
    expect(state()).toBe('looking');
    expect(app.order()).toEqual(before);
    expect(search().songs).toHaveLength(8);
    expect(search().max).toBeGreaterThan(4);
    await search().reply(news(2));
    expect(state()).toBe('done');
    expect(hers()).toEqual(before);
    expect(newIds()).toEqual(['new1', 'new2']);
    expect(app.announced.at(-1)).toBe(
      '2 new songs added. Your own songs are in the same order.',
    );
  });

  test('unticking takes them out, and ticking puts the same ones back', async () => {
    await withNew();
    turnOff('new2');
    const before = app.order();
    app.mix.setWantsNew(false);
    expect(app.order()).toEqual(hers());
    app.mix.setWantsNew(true);
    expect(app.order()).toEqual(before);
    expect(app.mix.get().mix?.off).toEqual(new Set(['new2']));
    expect(app.searches).toHaveLength(1);
  });

  test('they aren’t a change to her picks, so coming back keeps them', async () => {
    await withNew();
    const before = app.order();
    app.mix.close();
    app.mix.open();
    expect(app.order()).toEqual(before);
    expect(app.searches).toHaveLength(1);
    expect(app.picks.get().picks.items).toHaveLength(8);
  });

  test('the choice, the songs and which are off survive a reload', async () => {
    await withNew();
    turnOff('new3');
    const { mix } = app.mix.get();
    app = open(app.items);
    app.mix.open();
    expect(app.mix.get().wantsNew).toBe(true);
    expect(app.mix.get().mix).toEqual(mix);
    expect(state()).toBe('done');
    expect(app.searches).toHaveLength(0);
  });

  test('a reload while looking looks again', () => {
    app.mix.open();
    app.mix.setWantsNew(true);
    app = open(app.items);
    expect(app.searches).toHaveLength(0);
    app.mix.open();
    expect(app.searches).toHaveLength(1);
  });

  test('damaged new songs are dropped, and the mix is kept', async () => {
    await withNew();
    const before = hers();
    const stored = JSON.parse(app.items.get('playlister:mix:apple') ?? '');
    for (const added of [
      [{ song: news(1)[0], after: 99 }],
      [{ song: harbourSongs[0], after: 2 }],
      [{ after: 2 }],
      'x',
    ]) {
      stored.newSongs.added = added;
      app.items.set('playlister:mix:apple', JSON.stringify(stored));
      app = open(app.items);
      expect(app.order()).toEqual(before);
    }
  });

  test('a mix stored before there were new songs is kept', () => {
    app.mix.open();
    const before = app.order();
    const stored = JSON.parse(app.items.get('playlister:mix:apple') ?? '');
    delete stored.newSongs;
    app.items.set('playlister:mix:apple', JSON.stringify(stored));
    app = open(app.items);
    app.mix.open();
    expect(app.order()).toEqual(before);
  });

  test('Shuffle again keeps those on, and replaces those off from what it has', async () => {
    await withNew(news(6));
    const [off = ''] = newIds();
    const kept = newIds().slice(1);
    turnOff(off);
    app.mix.shuffle();
    expect(newIds()).toHaveLength(4);
    expect(newIds()).toEqual(expect.arrayContaining(kept));
    expect(newIds()).not.toContain(off);
    expect(app.searches).toHaveLength(1);
    expect(state()).toBe('done');
  });

  test('Shuffle again searches if it has no more, and never brings one back', async () => {
    await withNew(news(4));
    turnOff('new1');
    app.mix.shuffle();
    expect(newIds()).toEqual(['new2', 'new3', 'new4']);
    expect(state()).toBe('looking');
    await search().reply(news(5));
    expect(newIds()).toEqual(['new2', 'new3', 'new4', 'new5']);
    expect(app.announced.at(-1)).toContain('1 new song added.');
    app.mix.shuffle();
    expect(app.searches).toHaveLength(2);
  });

  test('says when there are no more good matches', async () => {
    await withNew(news(1));
    turnOff('new1');
    app.mix.shuffle();
    await search().reply(news(1));
    expect(newIds()).toEqual([]);
    expect(app.mix.get().newSongs).toEqual({ state: 'done', hasRunOut: true });
    expect(app.announced.at(-1)).toBe(
      'No more good matches, so none were added.',
    );
  });

  test('finding none is not a failure, and Shuffle again looks again', async () => {
    await withNew([]);
    expect(app.mix.get().newSongs).toEqual({ state: 'done', hasRunOut: false });
    expect(app.announced.at(-1)).toBe(
      'No good matches found, so nothing was added.',
    );
    app.mix.close();
    app.mix.open();
    expect(app.searches).toHaveLength(1);
    app.mix.shuffle();
    expect(app.searches).toHaveLength(2);
  });

  test('a failure leaves her mix alone, and waits for her to try again', async () => {
    app.mix.open();
    const before = app.mix.get().mix;
    app.mix.setWantsNew(true);
    await search().fail({ kind: 'offline' });
    expect(app.mix.get().newSongs).toMatchObject({
      state: 'failed',
      failure: { kind: 'offline' },
    });
    expect(app.mix.get().mix).toBe(before);
    app.mix.shuffle();
    app.mix.close();
    app.mix.open();
    expect(app.searches).toHaveLength(1);
    app.mix.lookAgain();
    expect(state()).toBe('looking');
    await search().reply(news(2));
    expect(newIds()).toHaveLength(2);
  });

  test('unticking forgets a failure', async () => {
    app.mix.open();
    app.mix.setWantsNew(true);
    await search().fail({ kind: 'offline' });
    app.mix.setWantsNew(false);
    expect(state()).toBe('idle');
    app.mix.setWantsNew(true);
    expect(state()).toBe('looking');
  });

  test.each<[string, () => void]>([
    ['leaves the screen', () => app.mix.close()],
    ['unticks the box', () => app.mix.setWantsNew(false)],
    ['signs out', () => app.mix.stop()],
    ['saves', () => app.mix.save()],
    ['reshuffles another playlist', () => void app.mix.startFresh()],
    ['starts over', () => app.mix.startOver()],
  ])('stops looking when she %s, and drops a late answer', async (_, act) => {
    app.mix.open();
    app.mix.setWantsNew(true);
    act();
    const { mix } = app.mix.get();
    const stored = app.items.get('playlister:mix:apple');
    expect(search().signal?.aborted).toBe(true);
    expect(state()).toBe('idle');
    await search().reply(news(4));
    expect(app.mix.get().mix).toBe(mix);
    expect(mix?.newIds.size ?? 0).toBe(0);
    expect(app.items.get('playlister:mix:apple')).toBe(stored);
  });

  test('a save meanwhile has only hers, and one that fails looks again', async () => {
    app.mix.open();
    app.mix.setWantsNew(true);
    await app.save({ kind: 'offline' });
    expect(app.saves[0]?.playlist.songs).toHaveLength(8);
    expect(app.searches).toHaveLength(2);
  });

  test('a shuffle meanwhile doesn’t stop it, and they go in the newest order', async () => {
    app.mix.open();
    app.mix.setWantsNew(true);
    app.mix.shuffle();
    const latest = app.order();
    await search().reply(news(3));
    expect(app.searches).toHaveLength(1);
    expect(hers()).toEqual(latest);
    expect(newIds()).toHaveLength(3);
  });

  test('looks again once her picks have changed, keeping those she left on', async () => {
    await withNew(news(3));
    app.mix.close();
    app.picks.addAlbumSongs(night, nightSongs);
    app.mix.open();
    expect(newIds()).toHaveLength(3);
    expect(app.searches).toHaveLength(2);
    expect(search().songs).toHaveLength(11);
    await search().reply(news(3, 4));
    expect(newIds()).toHaveLength(5);
  });

  describe('once her picks have changed', () => {
    const picksOf = (kind: string, count: number): Song[] =>
      Array.from({ length: count }, (_, index) =>
        makeSong({
          id: `${kind}${index}`,
          title: `${kind} ${index}`,
          artist: `${kind} artist ${index}`,
        }),
      );
    const pick = (songs: readonly Song[]) => {
      for (const song of songs) app.picks.addSong(song);
    };
    const countNew = (from: number, to: number) =>
      newIds().filter((id) => {
        const number = Number(id.slice('new'.length));
        return number >= from && number <= to;
      }).length;
    /** With 12 jazz songs, and the most new songs, numbered from 1. */
    async function withJazz(found = news(26)) {
      app.picks.clear();
      pick(picksOf('Jazz', 12));
      await withNew(found);
      expect(newIds()).toHaveLength(6);
      app.mix.close();
    }

    test('music she added gets new songs too, and those left on stay', async () => {
      await withJazz();
      const before = newIds();
      pick(picksOf('Rock', 12));
      app.mix.open();
      expect(newIds()).toEqual(before);
      await search().reply(news(32, 101));
      expect(newIds()).toEqual(expect.arrayContaining(before));
      expect(countNew(101, 132)).toBe(6);
      expect(app.announced.at(-1)).toContain('6 new songs added.');
    });

    test('adding music that she leaves out takes none away', async () => {
      app.mix.setLeaveOut('live', true);
      await withJazz();
      const before = newIds();
      pick(
        picksOf('Rock', 12).map((song) => ({
          ...song,
          title: `${song.title} (Live)`,
        })),
      );
      app.mix.open();
      expect(newIds()).toEqual(before);
    });

    test('music she swapped in isn’t crowded out by what suited the rest', async () => {
      await withJazz();
      for (const song of picksOf('Jazz', 12).slice(1)) {
        app.picks.removeSong(song);
      }
      pick(picksOf('Rock', 11));
      app.mix.open();
      await search().reply(news(26, 101));
      expect(countNew(1, 26)).toBe(1);
      expect(countNew(101, 126)).toBe(5);
    });

    test('that holds even if she had just run out of good matches', async () => {
      await withJazz(news(6));
      app.mix.open();
      turnOff('new1');
      app.mix.shuffle();
      app.mix.close();
      for (const song of picksOf('Jazz', 12).slice(1)) {
        app.picks.removeSong(song);
      }
      pick(picksOf('Rock', 11));
      app.mix.open();
      await search().reply(news(26, 101));
      expect(countNew(1, 6)).toBe(1);
      expect(countNew(101, 126)).toBe(5);
    });

    test('going back to the same picks before an answer looks again', async () => {
      await withJazz();
      const others = picksOf('Jazz', 12).slice(1);
      for (const song of others) app.picks.removeSong(song);
      pick(picksOf('Rock', 11));
      app.mix.open();
      app.mix.close();
      for (const song of picksOf('Rock', 11)) app.picks.removeSong(song);
      pick(others);
      app.mix.open();
      await search().reply(news(26));
      expect(newIds()).toHaveLength(6);
    });

    test('doesn’t say it found none if there was only no room for them', async () => {
      await withJazz();
      pick(picksOf('Rock', 1));
      app.mix.open();
      await search().reply(news(26, 101));
      expect(newIds()).toHaveLength(6);
      expect(app.announced.at(-1)).toBe(
        'There’s no room for more, so your new songs haven’t changed.',
      );
    });

    test('says there are no more if it finds only what she has', async () => {
      await withJazz();
      pick(picksOf('Rock', 12));
      app.mix.open();
      await search().reply([]);
      expect(newIds()).toHaveLength(6);
      expect(app.announced.at(-1)).toBe(
        'No more good matches, so none were added.',
      );
    });
  });

  test('saves those that are on, in the order shown, and says which were new', async () => {
    await withNew();
    turnOff('new2');
    const shown = app.mix.get().mix?.on;
    await app.save();
    expect(app.saves[0]?.playlist.songs).toEqual(shown);
    expect(shown).toHaveLength(11);
    const lastSave = app.mix.get().lastSave;
    expect(lastSave?.songs).toBe(app.mix.get().mix?.on);
    expect([...(lastSave?.newIds ?? [])].sort()).toEqual([
      'new1',
      'new3',
      'new4',
    ]);
    app = open(app.items);
    expect(app.mix.get().lastSave).toEqual(lastSave);
  });

  test('nothing about them changes during a save', async () => {
    await withNew();
    const { mix } = app.mix.get();
    app.mix.save();
    turnOff('new1');
    app.mix.setWantsNew(false);
    app.mix.lookAgain();
    expect(app.mix.get().mix).toBe(mix);
    expect(app.mix.get().wantsNew).toBe(true);
    expect(app.searches).toHaveLength(1);
  });

  test('typing a name keeps the same mix', async () => {
    await withNew();
    const { mix } = app.mix.get();
    app.mix.setName('For the car');
    expect(app.mix.get().mix).toBe(mix);
  });

  test('“Live recordings” takes out live ones, and hers don’t move', async () => {
    const [first, ...rest] = news(5);
    await withNew([{ ...(first as Song), title: 'New 1 (Live)' }, ...rest]);
    const before = hers();
    expect(newIds()).toContain('new1');
    app.mix.setLeaveOut('live', true);
    expect(newIds()).toEqual(['new2', 'new3', 'new4', 'new5']);
    expect(hers()).toEqual(before);
    expect(app.mix.get().mix?.live).toEqual([]);
    expect(app.searches).toHaveLength(1);
  });

  test('one she turned off stays away after leaving out live ones and back', async () => {
    const [first, ...rest] = news(4);
    await withNew([{ ...(first as Song), title: 'New 1 (Live)' }, ...rest]);
    turnOff('new1');
    app.mix.setLeaveOut('live', true);
    app.mix.setLeaveOut('live', false);
    app.mix.shuffle();
    expect(newIds()).toEqual(['new2', 'new3', 'new4']);
  });

  test('works with a completely random order', async () => {
    app.mix.open();
    app.mix.setMethod('random');
    app.mix.setWantsNew(true);
    await search().reply(news(4));
    app.mix.setMethod('spread');
    expect(newIds()).toHaveLength(4);
  });

  test('reshuffling a playlist starts without them, and Undo brings them back', async () => {
    await withNew();
    turnOff('new1');
    const before = app.mix.get().mix;
    app.mix.close();
    const undo = app.mix.startFresh();
    expect(newIds()).toEqual([]);
    undo();
    expect(app.order()).toEqual(before?.songs.map(({ id }) => id));
    expect(app.mix.get().mix?.off).toEqual(before?.off);
  });

  test('waits until at least two of hers are on', async () => {
    app.mix.open();
    const { songs = [] } = app.mix.get().mix ?? {};
    for (const song of songs.slice(1)) app.mix.setOn(song, false);
    app.mix.setWantsNew(true);
    expect(app.searches).toHaveLength(0);
    app.mix.setOn(songs[1] as Song, true);
    expect(app.searches).toHaveLength(1);
    await search().reply(news(4));
    expect(newIds()).toHaveLength(1);
  });
});
