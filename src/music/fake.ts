import { shuffled } from '../shuffle/random.ts';
import { type MusicFailure, MusicServiceError } from './errors.ts';
import type {
  ListOptions,
  MusicPlayer,
  MusicService,
  PlayerEvent,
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

/** Loads each song at once, unless told otherwise. */
export interface FakePlayer extends MusicPlayer {
  /** What can be heard, and whether it is paused. */
  readonly now: { songId: string; isPaused: boolean } | undefined;
  /** The song IDs passed to each `play`. */
  readonly asked: readonly string[][];
  /** Why each song can't be played, by ID. */
  failures: Record<string, MusicFailure>;
  /** Why the next `resume` fails. */
  resumeFailure?: MusicFailure | undefined;
  /** Holds back each song asked for. */
  hold?: Promise<void> | undefined;
  /** The song reaches its end, and the next one that can be played follows. */
  finishSong(): void;
  /** Something changes by itself. */
  emit(event: PlayerEvent): void;
}

export interface FakeMusicService extends MusicService {
  readonly player: FakePlayer;
  /** Everything passed to createPlaylist, oldest first. */
  readonly created: readonly NewPlaylist[];
  /** Makes the next call reject, whichever method it is. */
  failNext(failure: MusicFailure): void;
}

/** A song with believable defaults, for tests. */
export function makeSong(overrides: Partial<Song> = {}): Song {
  return { id: 'song', title: 'Song', artist: 'Artist', ...overrides };
}

function createFakePlayer(): FakePlayer {
  const listeners = new Set<(event: PlayerEvent) => void>();
  const asked: string[][] = [];
  let order: string[] = [];
  let passedOver: ReadonlySet<string> = new Set();
  let now: FakePlayer['now'];
  let run: symbol | undefined;

  function setPaused(isPaused: boolean) {
    if (now) now = { ...now, isPaused };
  }

  const player: FakePlayer = {
    get now() {
      return now;
    },
    asked,
    failures: {},
    async play(songs) {
      const mine = Symbol('play');
      run = mine;
      now = undefined;
      order = songs.map(({ id }) => id);
      asked.push(order);
      const [songId = ''] = order;
      await player.hold;
      if (run !== mine) return;
      const failure = player.failures[songId];
      if (failure) throw new MusicServiceError(failure);
      now = { songId, isPaused: false };
    },
    passOver(songIds) {
      passedOver = songIds;
    },
    reorder(songs) {
      if (run) order = songs.map(({ id }) => id);
    },
    pause: () => setPaused(true),
    async resume() {
      const failure = player.resumeFailure;
      player.resumeFailure = undefined;
      if (failure) throw new MusicServiceError(failure);
      setPaused(false);
    },
    stop() {
      run = undefined;
      now = undefined;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    finishSong() {
      const rest = order.slice(order.indexOf(now?.songId ?? '') + 1);
      const songId = rest.find(
        (id) =>
          !passedOver.has(id) && player.failures[id]?.kind !== 'unplayable',
      );
      const failure = songId && player.failures[songId];
      now = songId && !failure ? { songId, isPaused: false } : undefined;
      if (!songId) player.emit({ state: 'ended' });
      else if (failure) player.emit({ state: 'failed', songId, failure });
      else player.emit({ state: 'playing', songId });
    },
    emit(event) {
      for (const listener of listeners) listener(event);
    },
  };
  return player;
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
    player: createFakePlayer(),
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
