import type {
  Album,
  NewPlaylist,
  Playlist,
  PlaylistSongs,
  SavedPlaylist,
  SearchResults,
  Song,
} from './types.ts';

export type MusicMode = 'demo' | 'apple';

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
 * `search`, which returns only the best matches. The demo is the exception: it
 * stops at 200, the most Apple's public search gives.
 */
export interface MusicService {
  readonly mode: MusicMode;

  /** The demo needs no account, so it is always `signed-in`. */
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
