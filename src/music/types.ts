/**
 * Data shared by the whole app. IDs are opaque: they mean something only to
 * the MusicService that supplied them, so never mix or store them across modes.
 */

export interface Artist {
  id: string;
  name: string;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  /** Square image, ready to use as an <img> source. */
  artworkUrl?: string;
  releaseYear?: number;
  trackCount?: number;
}

export interface Song {
  /** What createPlaylist needs to save this song. */
  id: string;
  title: string;
  artist: string;
  albumId?: string;
  albumTitle?: string;
  discNumber?: number;
  trackNumber?: number;
  /** Identifies a recording, so it is the same on an album and a "best of". */
  isrc?: string;
  durationMs?: number;
  /** Square image, ready to use as an <img> source. */
  artworkUrl?: string;
  /** It can't be played, so show it but never pick or save it. */
  unavailable?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  artworkUrl?: string;
}

export interface SearchResults {
  artists: Artist[];
  albums: Album[];
  songs: Song[];
}

/** A song on a playlist that can't be saved to a new one, and so has no ID. */
export interface UnavailableSong {
  title: string;
  artist?: string;
}

export interface PlaylistSongs {
  songs: Song[];
  /** Songs she should be told were left out. */
  unavailable: UnavailableSong[];
}

export interface NewPlaylist {
  name: string;
  description?: string;
  /** Saved in exactly this order. */
  songs: readonly Song[];
}

export interface SavedPlaylist {
  id: string;
  name: string;
  /** True in demo mode, where nothing was saved to Apple Music. */
  simulated: boolean;
}
