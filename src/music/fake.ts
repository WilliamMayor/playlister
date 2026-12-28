import { shuffled } from '../shuffle/random.ts';
import { type MusicFailure, MusicServiceError } from './errors.ts';
import type {
  ListOptions,
  MusicService,
  RequestOptions,
  SignInState,
} from './service.ts';
import type {
  Album,
  Artist,
  NewPlaylist,
  Playlist,
  PlaylistSongs,
  Song,
} from './types.ts';

export interface FakeMusicData {
  signInState?: SignInState;
  artists?: Artist[];
  /** Belong to the artist whose name matches. */
  albums?: Album[];
  /** Belong to the album whose ID matches `albumId`. */
  songs?: Song[];
  /** What getRelatedSongs chooses from, best first. */
  related?: Song[];
  playlists?: (PlaylistSongs & { playlist: Playlist })[];
}

export interface FakeMusicService extends MusicService {
  /** Everything passed to createPlaylist, oldest first. */
  readonly created: readonly NewPlaylist[];
  /** Makes the next call reject, whichever method it is. */
  failNext(failure: MusicFailure): void;
}

/** A song with believable defaults, for tests. */
export function makeSong(overrides: Partial<Song> = {}): Song {
  return { id: 'song', title: 'Song', artist: 'Artist', ...overrides };
}

/** An in-memory MusicService, for tests. */
export function createFakeMusicService(
  data: FakeMusicData = {},
): FakeMusicService {
  const { artists = [], albums = [], songs = [], related = [] } = data;
  const playlists = [...(data.playlists ?? [])];
  const created: NewPlaylist[] = [];
  const listeners = new Set<() => void>();
  let signInState = data.signInState ?? 'signed-in';
  let nextFailure: MusicFailure | undefined;

  function begin(options?: RequestOptions) {
    options?.signal?.throwIfAborted();
    if (nextFailure) {
      const failure = nextFailure;
      nextFailure = undefined;
      throw new MusicServiceError(failure);
    }
  }

  function requireSignIn() {
    if (signInState !== 'signed-in') {
      throw new MusicServiceError({ kind: 'signed-out' });
    }
  }

  function setSignInState(state: SignInState) {
    if (state === signInState) return;
    signInState = state;
    for (const listener of listeners) listener();
  }

  function find<T>(items: readonly T[], matches: (item: T) => boolean): T {
    const item = items.find(matches);
    if (!item) throw new MusicServiceError({ kind: 'unknown' });
    return item;
  }

  function reportAll(items: readonly unknown[], options?: ListOptions) {
    options?.onProgress?.(items.length, items.length);
  }

  return {
    created,
    failNext(failure) {
      nextFailure = failure;
    },

    getSignInState: () => signInState,
    onSignInStateChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async signIn() {
      begin();
      setSignInState('signed-in');
    },
    async signOut() {
      begin();
      setSignInState('signed-out');
    },

    async search(term, options) {
      begin(options);
      const wanted = term.toLowerCase();
      const matches = (text: string) => text.toLowerCase().includes(wanted);
      return {
        artists: artists.filter(({ name }) => matches(name)),
        albums: albums.filter(({ title }) => matches(title)),
        songs: songs.filter(({ title }) => matches(title)),
      };
    },
    async getArtistAlbums(artistId, options) {
      begin(options);
      const { name } = find(artists, ({ id }) => id === artistId);
      const found = albums.filter(({ artist }) => artist === name);
      reportAll(found, options);
      return found;
    },
    async getAlbumSongs(id, options) {
      begin(options);
      const album = find(albums, (candidate) => candidate.id === id);
      const found = songs.filter(({ albumId }) => albumId === album.id);
      reportAll(found, options);
      return found;
    },

    async getRelatedSongs(given, max, random, options) {
      begin(options);
      const hers = new Set(given.map(({ artist }) => artist));
      const good = related.filter(
        ({ artist, unavailable }) => !unavailable && !hers.has(artist),
      );
      const chosen = new Set(shuffled(good, random).slice(0, max));
      return good.filter((song) => chosen.has(song));
    },

    async getLibraryPlaylists(options) {
      begin(options);
      requireSignIn();
      const found = playlists.map(({ playlist }) => playlist);
      reportAll(found, options);
      return found;
    },
    async getPlaylistSongs(playlistId, options) {
      begin(options);
      requireSignIn();
      const found = find(playlists, ({ playlist }) => {
        return playlist.id === playlistId;
      });
      reportAll(found.songs, options);
      return { songs: [...found.songs], unavailable: [...found.unavailable] };
    },
    async createPlaylist(newPlaylist) {
      begin();
      requireSignIn();
      const copy = { ...newPlaylist, songs: [...newPlaylist.songs] };
      created.push(copy);
      const playlist = {
        id: `created-${created.length}`,
        name: newPlaylist.name,
      };
      playlists.push({ playlist, songs: copy.songs, unavailable: [] });
      return playlist;
    },
  };
}
