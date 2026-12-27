import type { MusicFailure } from '../music/errors.ts';
import type { MusicService } from '../music/service.ts';
import type {
  Playlist,
  PlaylistSongs,
  UnavailableSong,
} from '../music/types.ts';
import type { PicksStore } from '../picks/picksStore.ts';
import { removeDuplicates } from '../shuffle/duplicates.ts';
import { createStore, type ReadableStore } from '../store.ts';
import { failureFrom } from '../ui/failureWords.ts';
import type { MixStore } from './mixStore.ts';

/** A playlist being made into a new mix, or what came of it. */
export type Reshuffle = { playlist: Playlist } & (
  | {
      state: 'loading';
      /** Missing until the first songs arrive. */
      loaded?: number;
      /** Missing when the service can't tell. */
      total?: number | undefined;
    }
  | {
      state: 'stopped';
      /** She went to another screen, rather than pressing Stop. */
      hasLeft: boolean;
    }
  | { state: 'failed'; failure: MusicFailure }
  | {
      state: 'too-few';
      /** Songs that can be used, repeats included. */
      usable: number;
      unavailable: readonly UnavailableSong[];
    }
  | {
      state: 'done';
      /** Songs on the playlist more than once, not counting the first time. */
      repeats: number;
      unavailable: readonly UnavailableSong[];
      /** Until Shuffle has taken the place of Your playlists. */
      isArriving: boolean;
    }
);

export interface ReshuffleStore extends ReadableStore<Reshuffle | undefined> {
  /**
   * Fetches the playlist's songs, then swaps her picks for them and makes a
   * mix. Nothing changes before that. Ignored while another playlist loads, or
   * during a save.
   */
  start(playlist: Playlist): void;
  /** For when she asks. Says that it was stopped. */
  stop(): void;
  /**
   * For when she clears her picks. Says nothing, because clearing them has its
   * own message, with an Undo that a new mix would take away.
   */
  cancel(): void;
  /** Forgets what came of the last one. */
  dismiss(): void;
  /**
   * Call after each change of screen. Stops one still loading, so that her
   * picks don't change while she is doing something else.
   */
  leaveScreen(): void;
  /** Call when signing out or leaving the demo. Says nothing. */
  close(): void;
}

interface ReshuffleOptions {
  announce(text: string): void;
  /** There is a new mix to show. */
  onReady(): void;
  /** Her earlier picks and mix are back. */
  onUndo(): void;
}

export function createReshuffleStore(
  service: Pick<MusicService, 'getPlaylistSongs'>,
  picks: Pick<PicksStore, 'get' | 'replaceAll' | 'stopAddingPlaylist'>,
  mix: Pick<MixStore, 'get' | 'startFresh'>,
  { announce, onReady, onUndo }: ReshuffleOptions,
): ReshuffleStore {
  const store = createStore<Reshuffle | undefined>(undefined);
  let request: AbortController | undefined;

  function end(result: Reshuffle | undefined) {
    request?.abort();
    request = undefined;
    store.set(result);
  }

  function stop(hasLeft: boolean) {
    const current = store.get();
    if (current?.state !== 'loading') return;
    end({ state: 'stopped', playlist: current.playlist, hasLeft });
  }

  async function start(playlist: Playlist) {
    const isAdding = picks.get().playlistAdd?.state === 'adding';
    if (request || isAdding || mix.get().isSaving) return;
    const mine = new AbortController();
    request = mine;
    // Also forgets what came of adding one, which this takes the place of.
    picks.stopAddingPlaylist();
    store.set({ state: 'loading', playlist });
    announce(`Reshuffling ${playlist.name}…`);

    let found: PlaylistSongs;
    try {
      found = await service.getPlaylistSongs(playlist.id, {
        signal: mine.signal,
        onProgress(loaded, total) {
          if (request !== mine) return;
          store.set({ state: 'loading', playlist, loaded, total });
        },
      });
    } catch (error) {
      if (request !== mine) return;
      end({ state: 'failed', playlist, failure: failureFrom(error) });
      return;
    }
    // Stopped, and maybe started again since.
    if (request !== mine) return;
    finish(playlist, found);
  }

  function finish(playlist: Playlist, { songs, unavailable }: PlaylistSongs) {
    // Counted as the shuffle will, or there could be a mix of one song.
    if (removeDuplicates(songs).songs.length < 2) {
      const usable = songs.length;
      end({ state: 'too-few', playlist, usable, unavailable });
      return;
    }
    let goBack = () => {};
    picks.replaceAll(playlist, songs, () => {
      goBack();
      onUndo();
    });
    goBack = mix.startFresh();
    const repeats = songs.length - new Set(songs.map(({ id }) => id)).size;
    end({ state: 'done', playlist, repeats, unavailable, isArriving: true });
    onReady();
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    start(playlist) {
      void start(playlist);
    },
    stop() {
      stop(false);
    },
    cancel() {
      if (request) end(undefined);
    },
    dismiss() {
      if (!request) store.set(undefined);
    },
    leaveScreen() {
      const current = store.get();
      if (current?.state === 'loading') stop(true);
      else if (current?.state === 'done' && current.isArriving) {
        store.set({ ...current, isArriving: false });
      } else store.set(undefined);
    },
    close() {
      end(undefined);
    },
  };
}
