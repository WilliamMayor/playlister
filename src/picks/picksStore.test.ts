import { beforeEach, describe, expect, test } from 'vitest';
import { MusicServiceError } from '../music/errors.ts';
import { createFakeMusicService, makeSong } from '../music/fake.ts';
import type { ListOptions } from '../music/service.ts';
import type {
  Album,
  Playlist,
  PlaylistSongs,
  Song,
  UnavailableSong,
} from '../music/types.ts';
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
const roadTrip: Playlist = { id: 'road', name: 'Road trip' };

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
  const playlistCalls: {
    signal: AbortSignal | undefined;
    progress(loaded: number, total?: number): void;
    reply(songs: Song[], unavailable?: UnavailableSong[]): void;
    fail(error: unknown): void;
  }[] = [];
  const service = {
    ...createFakeMusicService(),
    getPlaylistSongs(_id: string, options: ListOptions = {}) {
      return new Promise<PlaylistSongs>((resolve, fail) => {
        playlistCalls.push({
          signal: options.signal,
          progress: (...progress) => options.onProgress?.(...progress),
          reply: (songs, unavailable = []) => resolve({ songs, unavailable }),
          fail,
        });
      });
    },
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
  return {
    store,
    calls,
    playlistCalls,
    signals,
    announced,
    ids,
    service,
    storage,
  };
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

describe('an album with songs that can’t be played', () => {
  const [first, second, third] = harbourSongs as [Song, Song, Song];
  const gone = { ...second, unavailable: true };

  test('adds the others, and says some were left out', async () => {
    const { store, calls, ids } = app;
    store.addAlbum(harbour);
    calls.get('harbour')?.reply([first, gone, third]);
    await settle();
    expect(ids()).toEqual(['harbour1', 'harbour3']);
    expect(store.get().notice?.text).toBe(
      '1 song can’t be played. Added the rest of “Harbour Lights”',
    );
  });

  test('does not claim to add the others when she has them already', async () => {
    const { store, calls, ids } = app;
    store.addSong(first);
    store.addSong(third);
    store.addAlbum(harbour);
    calls.get('harbour')?.reply([first, gone, third]);
    await settle();
    expect(ids()).toEqual(['harbour1', 'harbour3']);
    expect(store.get().notice).toEqual({
      text: '1 song can’t be played. You already have the rest of “Harbour Lights”',
    });
  });

  test('adds nothing and says so when none can be', async () => {
    const { store, calls, ids, announced } = app;
    store.showAlbum(harbour.id);
    store.addAlbum(harbour);
    calls.get('harbour')?.reply([gone]);
    await settle();
    expect(ids()).toEqual([]);
    expect(store.get().notice).toBeUndefined();
    expect(store.get().failures.get('harbour')?.reason.kind).toBe('no-songs');
    expect(announced.at(-1)).toBe(
      'Harbour Lights not added. It has no songs we can use.',
    );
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

describe('adding a playlist', () => {
  /** Starts it, and returns the call it makes. */
  function start() {
    app.store.addPlaylist(roadTrip);
    const call = app.playlistCalls.at(-1);
    if (!call) throw new Error('Nothing was asked for.');
    return call;
  }
  const adding = () => app.store.get().playlistAdd;

  test('shows progress, then adds every song as one row', async () => {
    const { store, announced, ids } = app;
    const call = start();
    expect(adding()).toEqual({ state: 'adding', playlist: roadTrip });
    expect(announced).toEqual(['Adding Road trip…']);
    call.progress(2, 5);
    expect(adding()).toMatchObject({ loaded: 2, total: 5 });
    expect(ids()).toEqual([]);

    call.reply([...harbourSongs, ...nightSongs]);
    await settle();
    expect(ids()).toHaveLength(5);
    expect(store.get().picks.items[0]?.playlist).toEqual(roadTrip);
    expect(adding()).toEqual({
      state: 'added',
      playlist: roadTrip,
      added: 5,
      alreadyPicked: 0,
      repeats: 0,
      unavailable: [],
    });
    expect(store.get().notice?.text).toBe('Added “Road trip”');
  });

  test('counts every song that was not added', async () => {
    const { store, ids } = app;
    const [first, second, third] = harbourSongs as [Song, Song, Song];
    store.addSong(second);
    const gone = { title: 'Gone' };
    // One is picked already, and both it and another are there twice.
    start().reply([first, second, second, third, third], [gone]);
    await settle();
    expect(ids()).toEqual(['harbour2', 'harbour1', 'harbour3']);
    expect(adding()).toMatchObject({
      added: 2,
      alreadyPicked: 1,
      repeats: 2,
      unavailable: [gone],
    });
  });

  test('changes nothing when there is nothing new', async () => {
    const { store } = app;
    store.addSong(harbourSongs[0] as Song);
    store.dismissNotice();
    start().reply(harbourSongs.slice(0, 1));
    await settle();
    expect(adding()).toMatchObject({ added: 0, alreadyPicked: 1 });
    expect(store.get().notice).toBeUndefined();
  });

  test('stopping adds nothing, even if the songs still arrive', async () => {
    const call = start();
    app.store.stopAddingPlaylist();
    expect(call.signal?.aborted).toBe(true);
    call.progress(3, 3);
    call.reply(harbourSongs);
    await settle();
    expect(adding()).toBeUndefined();
    expect(app.ids()).toEqual([]);
  });

  test('a stopped request does not affect the one after it', async () => {
    const old = start();
    app.store.stopAddingPlaylist();
    const next = start();
    old.progress(9, 9);
    old.fail(new Error('aborted'));
    await settle();
    expect(adding()).toEqual({ state: 'adding', playlist: roadTrip });
    next.reply(harbourSongs);
    await settle();
    expect(app.ids()).toHaveLength(3);
  });

  test('only one at a time', () => {
    start();
    app.store.addPlaylist({ id: 'other', name: 'Other' });
    expect(app.playlistCalls).toHaveLength(1);
    expect(adding()?.playlist).toBe(roadTrip);
  });

  test('undoing one playlist leaves the next one loading', async () => {
    start().reply(harbourSongs);
    await settle();
    const next = start();
    next.progress(1, 2);
    app.store.undo();
    expect(app.ids()).toEqual([]);
    expect(adding()).toMatchObject({ state: 'adding', loaded: 1 });
    expect(next.signal?.aborted).toBe(false);
    next.reply(nightSongs);
    await settle();
    expect(app.ids()).toEqual(['night1', 'night2']);
  });

  test('undoing one playlist keeps the failure of the next', async () => {
    start().reply(harbourSongs);
    await settle();
    start().fail(new MusicServiceError({ kind: 'offline' }));
    await settle();
    app.store.undo();
    expect(adding()?.state).toBe('failed');
  });

  test('a failure adds nothing, and can be tried again', async () => {
    const call = start();
    call.progress(100, 214);
    call.fail(new MusicServiceError({ kind: 'offline' }));
    await settle();
    expect(adding()).toEqual({
      state: 'failed',
      playlist: roadTrip,
      failure: { kind: 'offline' },
    });
    expect(app.ids()).toEqual([]);
    start().reply(harbourSongs);
    await settle();
    expect(app.ids()).toHaveLength(3);
  });

  test('carries on when she changes screen, but its result goes', async () => {
    const call = start();
    app.store.leaveScreen();
    expect(adding()?.state).toBe('adding');
    call.reply(harbourSongs);
    await settle();
    expect(adding()?.state).toBe('added');
    app.store.leaveScreen();
    expect(adding()).toBeUndefined();
  });

  test.each(['clear', 'stopAddingAll'] as const)(
    '%s stops it',
    async (stop) => {
      const call = start();
      app.store[stop]();
      call.reply(harbourSongs);
      await settle();
      expect(adding()).toBeUndefined();
      expect(app.ids()).toEqual([]);
    },
  );

  test('undoing it also takes back what was said about it', async () => {
    start().reply(harbourSongs);
    await settle();
    app.store.undo();
    expect(app.ids()).toEqual([]);
    expect(adding()).toBeUndefined();
  });
});

describe('swapping every pick for a playlist', () => {
  test('takes one step, stops music still loading, and says how many went', async () => {
    const { store, calls, ids } = app;
    store.addAlbumSongs(harbour, harbourSongs);
    store.addAlbum(night);
    store.replaceAll(roadTrip, onAlbum(night, 2), () => {});
    expect(ids()).toEqual(['night1', 'night2']);
    expect(store.get().picks.items[0]?.playlist).toEqual(roadTrip);
    expect(store.get().notice?.text).toBe('Replaced your 3 picks');
    calls.get('night')?.reply(onAlbum(night, 3));
    await settle();
    expect(ids()).toHaveLength(2);
  });

  test('is undone on the next screen, which says so', () => {
    const { store, ids } = app;
    store.addSong(harbourSongs[0] as Song);
    let undone = 0;
    store.replaceAll(roadTrip, nightSongs, () => {
      undone++;
      // The screen changes back.
      store.leaveScreen();
    });
    expect(store.get().notice?.text).toBe('Replaced your 1 pick');
    store.leaveScreen();
    store.undo();
    expect(ids()).toEqual(['harbour1']);
    expect(undone).toBe(1);
    expect(store.get().notice?.text).toBe('Put back');
    store.leaveScreen();
    expect(store.get().notice).toBeUndefined();
  });

  test('says nothing if she had none', () => {
    const { store } = app;
    store.addSong(harbourSongs[0] as Song);
    store.removeSong(harbourSongs[0] as Song);
    store.replaceAll(roadTrip, nightSongs, () => {});
    expect(store.get().notice).toBeUndefined();
  });
});

describe('turning songs off in the mix', () => {
  const offIds = (store = app.store) =>
    store
      .get()
      .picks.items.filter(({ isOff }) => isOff)
      .map(({ song }) => song.id);
  const [first, second] = harbourSongs as [Song, Song, Song];
  beforeEach(() => app.store.addAlbumSongs(harbour, harbourSongs));

  test('is remembered, and keeps the song in her picks', () => {
    const { store, service, storage } = app;
    store.setOff([first.id, second.id], true);
    store.setOff([second.id], false);
    expect(offIds()).toEqual([first.id]);
    expect(store.get().picks.items).toHaveLength(3);
    expect(offIds(createPicksStore(service, storage, () => {}))).toEqual([
      first.id,
    ]);
  });

  test('is forgotten once the song is removed, unless that is undone', () => {
    const { store } = app;
    store.setOff([first.id], true);
    store.removeSong(first);
    store.undo();
    expect(offIds()).toEqual([first.id]);
    store.removeSong(first);
    store.addSong(first);
    expect(offIds()).toEqual([]);
  });

  test('is forgotten by clearing, unless that is undone', () => {
    const { store } = app;
    store.setOff([first.id], true);
    store.clear();
    store.undo();
    expect(offIds()).toEqual([first.id]);
  });

  test('lasts when an earlier change is undone', () => {
    const { store } = app;
    store.addSong(nightSongs[0] as Song);
    store.setOff([first.id], true);
    store.undo();
    expect(store.get().picks.items).toHaveLength(3);
    expect(offIds()).toEqual([first.id]);
  });

  test('is forgotten for a playlist with the same song, until undone', () => {
    const { store } = app;
    store.setOff([first.id], true);
    store.replaceAll(roadTrip, harbourSongs, () => {});
    expect(offIds()).toEqual([]);
    store.setOff([second.id], true);
    store.undo();
    expect(offIds()).toEqual([first.id]);
  });
});
