import type { RandomSource } from '../shuffle/random.ts';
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
}
