import { beforeEach, describe, expect, test } from 'vitest';
import { MusicServiceError } from '../music/errors.ts';
import { createFakeMusicService, makeSong } from '../music/fake.ts';
import type { ListOptions } from '../music/service.ts';
import type { PlaylistSongs, Song, UnavailableSong } from '../music/types.ts';
import { createPicksStore } from '../picks/picksStore.ts';
import { createRandom } from '../shuffle/random.ts';
import { createMixStore } from './mixStore.ts';
import { createReshuffleStore } from './reshuffleStore.ts';

const roadTrip = { id: 'road', name: 'Road trip' };
const songs = (count: number, name = 'Song'): Song[] =>
  Array.from({ length: count }, (_, index) =>
    makeSong({ id: `${name}${index + 1}`, title: `${name} ${index + 1}` }),
  );
const old = songs(4, 'Old');
const gone: UnavailableSong = { title: 'Gone' };
const settle = () => new Promise<void>((resolve) => setTimeout(resolve));

/** She has four picks, and a mix of them with a name she typed. */
function setUp() {
  const calls: {
    signal: AbortSignal | undefined;
    progress(loaded: number, total?: number): void;
    reply(songs: Song[], unavailable?: UnavailableSong[]): Promise<void>;
    fail(error: unknown): Promise<void>;
  }[] = [];
  const service = {
    ...createFakeMusicService({ mode: 'apple' }),
    getPlaylistSongs: (_id: string, options: ListOptions = {}) =>
      new Promise<PlaylistSongs>((resolve, reject) => {
        calls.push({
          signal: options.signal,
          progress: (...progress) => options.onProgress?.(...progress),
          reply(songs, unavailable = []) {
            resolve({ songs, unavailable });
            return settle();
          },
          fail(error) {
            reject(error);
            return settle();
          },
        });
      }),
    createPlaylist: () => new Promise<never>(() => {}),
  };
  const announced: string[] = [];
  const announce = (text: string) => void announced.push(text);
  const picks = createPicksStore(service, undefined, announce);
  const mix = createMixStore(service, picks, {
    storage: undefined,
    announce,
    onSaved: () => {},
    onLateSave: () => {},
    random: createRandom(1),
    today: () => new Date(2026, 11, 27),
  });
  const shown: string[] = [];
  const reshuffle = createReshuffleStore(service, picks, mix, {
    announce,
    onReady: () => void shown.push('shuffle'),
    onUndo: () => void shown.push('playlists'),
  });
  for (const song of old) picks.addSong(song);
  mix.shuffle();
  mix.setName('For the car');
  picks.dismissNotice();
  return {
    picks,
    mix,
    reshuffle,
    calls,
    announced,
    shown,
    pickedIds: () => picks.get().picks.items.map(({ song }) => song.id),
    /** Starts it, and returns the call it makes. */
    start() {
      reshuffle.start(roadTrip);
      const call = calls.at(-1);
      if (!call) throw new Error('Nothing was asked for.');
      return call;
    },
  };
}

let app: ReturnType<typeof setUp>;
beforeEach(() => {
  app = setUp();
});

/** Her picks, mix and name are exactly as they were. */
function expectUnchanged(before: ReturnType<typeof snapshot>) {
  expect(snapshot()).toEqual(before);
  expect(app.shown).toEqual([]);
}
function snapshot() {
  const { mix, name, isNameTyped } = app.mix.get();
  const { picks, notice } = app.picks.get();
  return { mix, name, isNameTyped, picks, notice };
}

describe('reshuffling a playlist', () => {
  test('changes nothing until every song is here, then shows a mix of only those', async () => {
    const before = snapshot();
    const call = app.start();
    expect(app.announced.at(-1)).toBe('Reshuffling Road trip…');
    call.progress(2, 3);
    expect(app.reshuffle.get()).toEqual({
      state: 'loading',
      playlist: roadTrip,
      loaded: 2,
      total: 3,
    });
    expectUnchanged(before);

    await call.reply(songs(3));
    expect(app.shown).toEqual(['shuffle']);
    expect(app.pickedIds()).toEqual(['Song1', 'Song2', 'Song3']);
    const { mix, name } = app.mix.get();
    expect(mix?.songs.map(({ id }) => id).sort()).toEqual(app.pickedIds());
    expect(mix?.songs.map(({ id }) => id)).not.toEqual(app.pickedIds());
    expect(name).toBe('Road trip 27 Dec');
    expect(app.picks.get().notice?.text).toBe('Replaced your 4 picks');
  });

  test('Undo puts back her picks, mix and name, and goes back', async () => {
    const before = snapshot();
    await app.start().reply(songs(3));
    app.reshuffle.leaveScreen();
    app.mix.shuffle();
    app.picks.undo();
    expect(app.shown).toEqual(['shuffle', 'playlists']);
    expect(snapshot()).toEqual({
      ...before,
      notice: { text: 'Put back', outlivesScreen: true },
    });
  });

  test('says what was left out on Shuffle, and only there', async () => {
    const [first, second] = songs(2) as [Song, Song];
    await app.start().reply([first, second, first], [gone]);
    // Your playlists closes.
    app.reshuffle.leaveScreen();
    expect(app.reshuffle.get()).toMatchObject({
      state: 'done',
      repeats: 1,
      unavailable: [gone],
    });
    app.reshuffle.leaveScreen();
    expect(app.reshuffle.get()).toBeUndefined();
  });

  test('takes the place of what was said about adding a playlist', async () => {
    app.picks.addPlaylist(roadTrip);
    await app.calls[0]?.fail(new Error());
    expect(app.picks.get().playlistAdd?.state).toBe('failed');
    app.start();
    expect(app.picks.get().playlistAdd).toBeUndefined();
  });
});

describe('it cannot start', () => {
  test('during another', () => {
    app.start();
    app.reshuffle.start({ id: 'other', name: 'Other' });
    expect(app.calls).toHaveLength(1);
  });

  test('while a playlist is being added', () => {
    app.picks.addPlaylist(roadTrip);
    app.reshuffle.start(roadTrip);
    expect(app.calls).toHaveLength(1);
    expect(app.picks.get().playlistAdd?.state).toBe('adding');
  });

  test('during a save', () => {
    app.mix.save();
    app.reshuffle.start(roadTrip);
    expect(app.calls).toHaveLength(0);
  });
});

describe('her picks and mix stay as they were', () => {
  const only = songs(1);
  const [song] = only as [Song];
  test.each<[string, Song[], UnavailableSong[], number]>([
    ['it is empty', [], [], 0],
    ['it has one song', only, [], 1],
    ['one song can be used', only, [gone], 1],
    ['none can be used', [], [gone, gone], 0],
    ['one song is there twice', [song, song], [], 2],
    ['one song is there on two albums', [song, { ...song, id: 'x' }], [], 2],
  ])('when %s', async (_, found, unavailable, usable) => {
    const before = snapshot();
    await app.start().reply(found, unavailable);
    expectUnchanged(before);
    expect(app.reshuffle.get()).toEqual({
      state: 'too-few',
      playlist: roadTrip,
      usable,
      unavailable,
    });
  });

  test('when it fails, and it can be tried again', async () => {
    const before = snapshot();
    const call = app.start();
    call.progress(100, 214);
    await call.fail(new MusicServiceError({ kind: 'offline' }));
    expectUnchanged(before);
    expect(app.reshuffle.get()).toEqual({
      state: 'failed',
      playlist: roadTrip,
      failure: { kind: 'offline' },
    });
    await app.start().reply(songs(3));
    expect(app.shown).toEqual(['shuffle']);
  });

  test('when she stops it, even if the songs still arrive', async () => {
    const before = snapshot();
    const call = app.start();
    app.reshuffle.stop();
    expect(call.signal?.aborted).toBe(true);
    call.progress(3, 3);
    await call.reply(songs(3));
    expectUnchanged(before);
    expect(app.reshuffle.get()).toMatchObject({
      state: 'stopped',
      hasLeft: false,
    });
  });

  test('when she leaves, and the next screen says so', async () => {
    const before = snapshot();
    const call = app.start();
    app.reshuffle.leaveScreen();
    expect(call.signal?.aborted).toBe(true);
    await call.reply(songs(3));
    expectUnchanged(before);
    expect(app.reshuffle.get()).toMatchObject({
      state: 'stopped',
      hasLeft: true,
    });
    app.reshuffle.leaveScreen();
    expect(app.reshuffle.get()).toBeUndefined();
  });

  test('when she clears her picks, which can still be undone', async () => {
    const before = snapshot();
    const call = app.start();
    app.reshuffle.cancel();
    app.picks.clear();
    expect(call.signal?.aborted).toBe(true);
    expect(app.reshuffle.get()).toBeUndefined();
    await call.reply(songs(3));
    expect(app.shown).toEqual([]);
    expect(app.pickedIds()).toEqual([]);
    app.picks.undo();
    expectUnchanged({ ...before, notice: { text: 'Put back' } });
  });

  test('when she signs out, which needs no message', async () => {
    const before = snapshot();
    const call = app.start();
    app.reshuffle.close();
    await call.reply(songs(3));
    expectUnchanged(before);
    expect(app.reshuffle.get()).toBeUndefined();
  });
});

test('a stopped one does not affect the one after it', async () => {
  const stopped = app.start();
  app.reshuffle.stop();
  const next = app.start();
  stopped.progress(9, 9);
  await stopped.fail(new Error('aborted'));
  expect(app.reshuffle.get()).toEqual({
    state: 'loading',
    playlist: roadTrip,
  });
  await next.reply(songs(3));
  expect(app.shown).toEqual(['shuffle']);
});
