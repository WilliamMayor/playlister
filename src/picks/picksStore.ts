import type { MusicFailure } from '../music/errors.ts';
import type { MusicService } from '../music/service.ts';
import type {
  Album,
  Playlist,
  PlaylistSongs,
  Song,
  UnavailableSong,
} from '../music/types.ts';
import { createStore, type ReadableStore } from '../store.ts';
import { failureFrom, notAddedReason } from '../ui/failureWords.ts';
import { count } from '../ui/words.ts';
import {
  addSongs,
  learnAlbum,
  type Pick,
  type PickRow,
  type Picks,
  pickedSongsOnAlbum,
  removeSongs,
  setOff,
  withAlbum,
} from './picks.ts';
import { loadPicks, type PicksStorage, savePicks } from './storedPicks.ts';

export interface AddFailure {
  album: Album;
  reason: MusicFailure | { kind: 'no-songs' };
  /** Its button wasn't on the screen, so the message goes at the top. */
  away: boolean;
}

/** A playlist whose songs are being added, or what came of it. */
export type PlaylistAdd = { playlist: Playlist } & (
  | {
      state: 'adding';
      /** Missing until the first songs arrive. */
      loaded?: number;
      /** Missing when the service can't tell. */
      total?: number | undefined;
    }
  | { state: 'failed'; failure: MusicFailure }
  | {
      state: 'added';
      /** These four account for every song on the playlist. */
      added: number;
      alreadyPicked: number;
      /** Songs on the playlist more than once, not counting the first time. */
      repeats: number;
      unavailable: readonly UnavailableSong[];
    }
);

export interface Notice {
  text: string;
  /** What Undo goes back to. */
  undo?: readonly Pick[];
  /** Set if Undo also has more than her picks to put back. */
  onUndo?: () => void;
  /** Stays when the screen next changes, but not the time after. */
  outlivesScreen?: boolean;
}

export interface PicksState {
  picks: Picks;
  /** Albums whose songs are still being fetched, by ID. */
  adding: ReadonlyMap<string, Album>;
  /** Albums that couldn't be added, by ID. */
  failures: ReadonlyMap<string, AddFailure>;
  /** One at a time. Its result stays until she changes screen. */
  playlistAdd: PlaylistAdd | undefined;
  /** The latest change, until she dismisses it or changes screen. */
  notice: Notice | undefined;
}

export interface PicksStore extends ReadableStore<PicksState> {
  addSong(song: Song): void;
  removeSong(song: Song): void;
  /** Fetches the album's songs, then adds them. */
  addAlbum(album: Album): void;
  stopAdding(albumId: string): void;
  /** Call this when signing out. */
  stopAddingAll(): void;
  /** For an album whose songs are already loaded. */
  addAlbumSongs(album: Album, songs: readonly Song[]): void;
  /** Fetches the playlist's songs, then adds them. Ignored during another. */
  addPlaylist(playlist: Playlist): void;
  stopAddingPlaylist(): void;
  removeAlbum(album: Album): void;
  learnAlbum(album: Album, songs: readonly Song[]): void;
  /**
   * Swaps every pick for a playlist's songs, and stops music still loading.
   * Offers Undo on the next screen, and calls `onUndo` once her picks are back.
   */
  replaceAll(
    playlist: Playlist,
    songs: readonly Song[],
    onUndo: () => void,
  ): void;
  removeRow(row: PickRow): void;
  /** Turns songs off in the mix, or back on. Says nothing. */
  setOff(songIds: readonly string[], isOff: boolean): void;
  /**
   * Also stops albums and playlists still loading. Set `outlivesScreen` if the screen is about
   * to change, so that Undo is offered on the next one.
   */
  clear(options?: { outlivesScreen: boolean }): void;
  undo(): void;
  dismissNotice(): void;
  /** Clears messages that belong to the screen she is leaving. */
  leaveScreen(): void;
  /** Says an album's button is on screen. Returns a function to end that. */
  showAlbum(albumId: string): () => void;
  /** Reads the stored picks again, after another tab changed them. */
  reload(): void;
}

export function createPicksStore(
  service: globalThis.Pick<MusicService, 'getAlbumSongs' | 'getPlaylistSongs'>,
  storage: PicksStorage | undefined,
  announce: (text: string) => void,
): PicksStore {
  const store = createStore<PicksState>({
    picks: loadPicks(storage),
    adding: new Map(),
    failures: new Map(),
    playlistAdd: undefined,
    notice: undefined,
  });
  const requests = new Map<string, AbortController>();
  let playlistRequest: AbortController | undefined;
  /** Undoing this one also takes back the playlist's result. */
  let playlistNotice: Notice | undefined;
  const onScreen = new Map<string, number>();

  const update = (changes: Partial<PicksState>) =>
    store.set({ ...store.get(), ...changes });

  function setPicks(picks: Picks, changes: Partial<PicksState> = {}) {
    update({ picks, ...changes });
    savePicks(storage, picks);
  }

  /** Makes a change she can undo. */
  function change(
    picks: Picks,
    text: string,
    changes: Partial<PicksState> = {},
  ) {
    const before = store.get().picks.items;
    const notice = picks.items === before ? { text } : { text, undo: before };
    setPicks(picks, { notice, ...changes });
  }

  function setFailure(albumId: string, failure: AddFailure | undefined) {
    const failures = new Map(store.get().failures);
    if (failure) failures.set(albumId, failure);
    else failures.delete(albumId);
    update({ failures });
  }

  function stopAdding(albumId: string) {
    requests.get(albumId)?.abort();
    requests.delete(albumId);
    const adding = new Map(store.get().adding);
    adding.delete(albumId);
    update({ adding });
  }

  function stopAddingAll() {
    for (const albumId of requests.keys()) stopAdding(albumId);
    stopAddingPlaylist();
  }

  function stopAddingPlaylist() {
    playlistRequest?.abort();
    playlistRequest = undefined;
    update({ playlistAdd: undefined });
  }

  function addAlbumSongs(album: Album, songs: readonly Song[]) {
    stopAdding(album.id);
    setFailure(album.id, undefined);
    const known = learnAlbum(store.get().picks, album, songs);
    const next = addSongs(known, withAlbum(album, songs));
    const rest =
      next === known ? 'You already have the rest of' : 'Added the rest of';
    const left = songs.filter(({ unavailable }) => unavailable).length;
    // The count goes first, because a long title is cut short.
    const text =
      left > 0
        ? `${count(left, 'song')} can’t be played. ${rest} “${album.title}”`
        : `Added “${album.title}”`;
    change(next, text);
  }

  async function addAlbum(album: Album) {
    if (requests.has(album.id)) return;
    const request = new AbortController();
    requests.set(album.id, request);
    setFailure(album.id, undefined);
    update({ adding: new Map(store.get().adding).set(album.id, album) });
    announce(`Adding ${album.title}…`);

    let songs: Song[] = [];
    let reason: AddFailure['reason'] = { kind: 'no-songs' };
    try {
      songs = await service.getAlbumSongs(album.id, { signal: request.signal });
    } catch (error) {
      reason = failureFrom(error);
    }
    // Stopped, and maybe started again since.
    if (requests.get(album.id) !== request) return;
    if (songs.some(({ unavailable }) => !unavailable)) {
      addAlbumSongs(album, songs);
      return;
    }
    stopAdding(album.id);
    const away = !onScreen.has(album.id);
    setFailure(album.id, { album, reason, away });
    // Away, the message at the top announces itself.
    if (away) return;
    announce(`${album.title} not added. ${notAddedReason(reason)}`.trim());
  }

  async function addPlaylist(playlist: Playlist) {
    if (playlistRequest) return;
    const request = new AbortController();
    playlistRequest = request;
    update({ playlistAdd: { state: 'adding', playlist } });
    announce(`Adding ${playlist.name}…`);

    let found: PlaylistSongs | undefined;
    let failure: MusicFailure = { kind: 'unknown' };
    try {
      found = await service.getPlaylistSongs(playlist.id, {
        signal: request.signal,
        onProgress(loaded, total) {
          if (playlistRequest !== request) return;
          update({ playlistAdd: { state: 'adding', playlist, loaded, total } });
        },
      });
    } catch (error) {
      failure = failureFrom(error);
    }
    // Stopped, and maybe started again since.
    if (playlistRequest !== request) return;
    playlistRequest = undefined;
    if (!found) {
      update({ playlistAdd: { state: 'failed', playlist, failure } });
      return;
    }
    const { songs, unavailable } = found;
    const { picks } = store.get();
    const { id, name } = playlist;
    const next = addSongs(picks, songs, { id, name });
    const added = next.items.length - picks.items.length;
    const repeats = songs.length - new Set(songs.map((song) => song.id)).size;
    const playlistAdd: PlaylistAdd = {
      state: 'added',
      playlist,
      added,
      alreadyPicked: songs.length - repeats - added,
      repeats,
      unavailable,
    };
    if (added === 0) {
      update({ playlistAdd });
      return;
    }
    change(next, `Added “${name}”`, { playlistAdd });
    playlistNotice = store.get().notice;
  }

  return {
    get: store.get,
    subscribe: store.subscribe,

    addSong(song) {
      change(addSongs(store.get().picks, [song]), `Added “${song.title}”`);
    },
    removeSong(song) {
      const { picks } = store.get();
      change(removeSongs(picks, [song.id]), `Removed “${song.title}”`);
    },
    addAlbum(album) {
      void addAlbum(album);
    },
    stopAdding,
    stopAddingAll,
    addAlbumSongs,
    addPlaylist(playlist) {
      void addPlaylist(playlist);
    },
    stopAddingPlaylist,
    removeAlbum(album) {
      stopAdding(album.id);
      const { picks } = store.get();
      const songIds = pickedSongsOnAlbum(picks, album.id);
      change(removeSongs(picks, songIds), `Removed “${album.title}”`);
    },
    learnAlbum(album, songs) {
      setPicks(learnAlbum(store.get().picks, album, songs));
    },
    replaceAll({ id, name }, songs, onUndo) {
      stopAddingAll();
      const { picks } = store.get();
      const before = picks.items;
      const next = addSongs({ ...picks, items: [] }, songs, { id, name });
      const notice: Notice = {
        text: `Replaced your ${count(before.length, 'pick')}`,
        undo: before,
        onUndo,
        outlivesScreen: true,
      };
      setPicks(next, { notice: before.length > 0 ? notice : undefined });
    },
    removeRow({ name, songs }) {
      const songIds = songs.map(({ id }) => id);
      const picks = removeSongs(store.get().picks, songIds);
      change(picks, `Removed “${name}”`);
    },
    setOff(songIds, isOff) {
      setPicks(setOff(store.get().picks, songIds, isOff));
    },
    clear(options) {
      stopAddingAll();
      const { picks } = store.get();
      const cleared = count(picks.items.length, 'song');
      change({ ...picks, items: [] }, `Cleared ${cleared}`);
      const { notice } = store.get();
      if (notice && options) update({ notice: { ...notice, ...options } });
    },
    undo() {
      const { picks, notice, playlistAdd } = store.get();
      if (!notice?.undo) return;
      // Another playlist may be loading by now, or have failed.
      if (notice === playlistNotice && playlistAdd?.state === 'added') {
        update({ playlistAdd: undefined });
      }
      const { onUndo } = notice;
      // Songs she has turned on or off since stay that way, unless these are
      // other picks altogether.
      const latest = new Map(picks.items.map((pick) => [pick.song.id, pick]));
      const items = onUndo
        ? notice.undo
        : notice.undo.map((pick) => latest.get(pick.song.id) ?? pick);
      const undone = { ...picks, items };
      // More to put back means going back to the screen it was changed on.
      setPicks(undone, {
        notice: { text: 'Put back', ...(onUndo && { outlivesScreen: true }) },
      });
      onUndo?.();
    },
    dismissNotice() {
      update({ notice: undefined });
    },
    leaveScreen() {
      const { failures: all, notice: old, playlistAdd } = store.get();
      const failures = new Map([...all].filter(([, { away }]) => !away));
      const notice = old?.outlivesScreen
        ? { ...old, outlivesScreen: false }
        : undefined;
      update({
        notice,
        failures,
        playlistAdd: playlistAdd?.state === 'adding' ? playlistAdd : undefined,
      });
    },
    showAlbum(albumId) {
      onScreen.set(albumId, (onScreen.get(albumId) ?? 0) + 1);
      return () => {
        const left = (onScreen.get(albumId) ?? 1) - 1;
        if (left > 0) onScreen.set(albumId, left);
        else onScreen.delete(albumId);
      };
    },
    reload() {
      const picks = loadPicks(storage);
      update({ picks, notice: undefined });
    },
  };
}
