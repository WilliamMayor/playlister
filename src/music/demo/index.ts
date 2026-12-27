import { MusicServiceError } from '../errors.ts';
import type { MusicService } from '../service.ts';
import type { Song } from '../types.ts';
import {
  askItunes,
  MAX_RESULTS,
  toAlbums,
  toArtists,
  toSongs,
} from './itunes.ts';
import { examplePlaylists } from './playlists.ts';

/** Apple allows only about 20 calls a minute, and a search takes three. */
const TYPING_PAUSE_MS = 300;

/**
 * Longer than a double-click. If the last screen came sooner, the second click
 * would press whatever is now where Save was.
 */
const SAVING_MS = 600;

/** Real music from Apple's public search, but saving is only simulated. */
export function createDemoMusicService(): MusicService {
  const remembered = new Map<string, unknown>();
  let savedCount = 0;

  /** Copies, so that a caller changing its list doesn't change ours. */
  async function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (!remembered.has(key)) remembered.set(key, await load());
    return structuredClone(remembered.get(key) as T);
  }

  return {
    mode: 'demo',
    getSignInState: () => 'signed-in',
    onSignInStateChange: () => () => {},
    async signIn() {},
    async signOut() {},

    async search(term, { signal } = {}) {
      signal?.throwIfAborted();
      const wanted = term.trim().toLowerCase();
      if (!wanted) return { artists: [], albums: [], songs: [] };

      return remember(`search ${wanted}`, async () => {
        await pause(TYPING_PAUSE_MS, signal);
        // One call can ask for all three, but then popular songs crowd out
        // the rest: "adele" finds no albums.
        const find = (entity: string, limit: string) =>
          askItunes('search', { term: wanted, entity, limit }, signal);
        const [artists, albums, songs] = await Promise.all([
          find('musicArtist', '10'),
          find('album', '25'),
          find('song', '50'),
        ]);
        return {
          artists: toArtists(artists),
          albums: toAlbums(albums),
          songs: toSongs(songs),
        };
      });
    },

    async getArtistAlbums(artistId, { signal, onProgress } = {}) {
      signal?.throwIfAborted();
      const albums = await remember(`artist ${artistId}`, async () =>
        toAlbums(await lookUp(artistId, 'album', signal)),
      );
      onProgress?.(albums.length, albums.length);
      return albums;
    },

    async getAlbumSongs(albumId, { signal, onProgress } = {}) {
      signal?.throwIfAborted();
      const songs = await remember(`album ${albumId}`, async () =>
        toSongs(await lookUp(albumId, 'song', signal)).sort(byAlbumOrder),
      );
      onProgress?.(songs.length, songs.length);
      return songs;
    },

    async getLibraryPlaylists({ signal, onProgress } = {}) {
      signal?.throwIfAborted();
      onProgress?.(examplePlaylists.length, examplePlaylists.length);
      return examplePlaylists.map(({ id, name }) => ({ id, name }));
    },

    async getPlaylistSongs(playlistId, { signal, onProgress } = {}) {
      signal?.throwIfAborted();
      const example = examplePlaylists.find(({ id }) => id === playlistId);
      if (!example) throw new MusicServiceError({ kind: 'unknown' });

      const found = await remember(`playlist ${playlistId}`, async () => {
        const ids = example.songs.flatMap(({ id }) => id ?? []);
        return toSongs(await askItunes('lookup', { id: ids.join() }, signal));
      });
      const byId = new Map(found.map((song) => [song.id, song]));
      const songs: Song[] = [];
      const unavailable = [];
      for (const { id, title, artist } of example.songs) {
        const song = id && byId.get(id);
        if (song) songs.push(song);
        else unavailable.push({ title, artist });
      }
      onProgress?.(songs.length, songs.length);
      return { songs, unavailable };
    },

    async createPlaylist({ name }) {
      await pause(SAVING_MS);
      savedCount += 1;
      return { id: `simulated-${savedCount}`, name, simulated: true };
    },
  };
}

/** The reply starts with the album or artist itself, so empty means unknown. */
async function lookUp(id: string, entity: string, signal?: AbortSignal) {
  const limit = String(MAX_RESULTS);
  const items = await askItunes('lookup', { id, entity, limit }, signal);
  if (items.length === 0) throw new MusicServiceError({ kind: 'unknown' });
  return items;
}

function byAlbumOrder(a: Song, b: Song): number {
  return (
    (a.discNumber ?? 0) - (b.discNumber ?? 0) ||
    (a.trackNumber ?? 0) - (b.trackNumber ?? 0)
  );
}

/** Waits, unless aborted first. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}
