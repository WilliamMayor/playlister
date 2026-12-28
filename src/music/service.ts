import type { RandomSource } from '../shuffle/random.ts';
import type { MusicFailure } from './errors.ts';
import type {
  Album,
  NewPlaylist,
  Playlist,
  PlaylistSongs,
  SavedPlaylist,
  SearchResults,
  Song,
} from './types.ts';

/** `checking` lasts until the service knows whether an earlier sign-in holds. */
export type SignInState = 'checking' | 'signed-out' | 'signed-in';

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface ListOptions extends RequestOptions {
  /** Called as pages arrive. `total` is missing when the service can't tell. */
  onProgress?: (loaded: number, total?: number) => void;
}

/** What the player is doing, when that changes by itself. */
export type PlayerEvent =
  | { state: 'loading' | 'playing' | 'paused'; songId: string }
  /** It stopped at this song. Never `unplayable`: those are passed over. */
  | { state: 'failed'; songId: string; failure: MusicFailure }
  /** Nothing is left to play. */
  | { state: 'ended' };

/** Plays full songs, never previews. Nothing plays until `play` is called. */
export interface MusicPlayer {
  /**
   * Plays the first song, then the others in this order. Resolves once the
   * first can be heard, and rejects if it can't be played. After that, songs
   * that can't be played are passed over, and only the events tell.
   *
   * Takes the place of whatever was playing. If `play` or `stop` is called
   * meanwhile, resolves without playing. Call it from a press, or the browser
   * may block the sound.
   */
  play(songs: readonly Song[]): Promise<void>;
  /**
   * Songs to leave out from now on, by ID, in place of any given before. It
   * goes past them without a word. The song it is on carries on, and `play`
   * still plays its first song.
   */
  passOver(songIds: ReadonlySet<string>): void;
  /**
   * The list has changed around the song it is on, which carries on. `songs`
   * starts with that one, and the rest follow it from now on. Does nothing
   * after `stop`.
   */
  reorder(songs: readonly Song[]): void;
  pause(): void;
  /**
   * Carries on from the same point after `pause`. If it rejects as `unknown`,
   * `play` may still work, or give the reason.
   */
  resume(): Promise<void>;
  /** Forgets the songs too, so only `play` can follow. */
  stop(): void;
  /** Returns a function that stops it. */
  onChange(listener: (event: PlayerEvent) => void): () => void;
}

/**
 * Everything the app can ask of a music service. Screens use only this, never
 * a particular service.
 *
 * Failures: every promise rejects with a MusicServiceError, whose `failure`
 * says what went wrong. The one exception is an aborted `signal`, which rejects
 * with the signal's reason, as fetch does. Finding nothing is not a failure: it
 * resolves with empty lists.
 *
 * Lists are always complete. Services follow pagination themselves, except in
 * `search`, which returns only the best matches.
 */
export interface MusicService {
  getSignInState(): SignInState;
  /** Calls `listener` after each change. Returns a function that stops it. */
  onSignInStateChange(listener: () => void): () => void;
  /** Call from a click: it may open a window, which browsers otherwise block. */
  signIn(): Promise<void>;
  signOut(): Promise<void>;

  /** May include songs marked `unavailable`. */
  search(term: string, options?: RequestOptions): Promise<SearchResults>;
  getArtistAlbums(artistId: string, options?: ListOptions): Promise<Album[]>;
  /** In album order. May include songs marked `unavailable`. */
  getAlbumSongs(albumId: string, options?: ListOptions): Promise<Song[]>;

  /**
   * Songs like these, by artists who aren't in them: one for each new artist,
   * best match first. Returns only good matches, so often fewer than `max`, and
   * maybe none. If there are more, `random` decides which.
   *
   * If the service could only answer in part, returns what it found. It rejects
   * if that is nothing.
   */
  getRelatedSongs(
    songs: readonly Song[],
    max: number,
    random: RandomSource,
    options?: RequestOptions,
  ): Promise<Song[]>;

  getLibraryPlaylists(options?: ListOptions): Promise<Playlist[]>;
  /** In playlist order. */
  getPlaylistSongs(
    playlistId: string,
    options?: ListOptions,
  ): Promise<PlaylistSongs>;
  /**
   * Always makes a new playlist: Apple can't change an existing one. It can't
   * be aborted, because the playlist might be created anyway.
   */
  createPlaylist(playlist: NewPlaylist): Promise<SavedPlaylist>;

  readonly player: MusicPlayer;
}
