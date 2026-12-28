import { MusicServiceError } from '../errors.ts';
import type { ListOptions, MusicService } from '../service.ts';
import type { PlaylistSongs } from '../types.ts';
import {
  type Resource,
  toAlbum,
  toArtist,
  toPlaylist,
  toSong,
} from './convert.ts';
import { createApplePlayer } from './player.ts';
import { findRelatedSongs } from './related.ts';
import { savePlaylist } from './save.ts';
import {
  CATALOG,
  createSession,
  LIBRARY_PLAYLISTS,
  type Params,
  statusOf,
} from './session.ts';

interface Page {
  data?: Resource[];
  next?: string;
  /** Not documented, so it may be missing. */
  meta?: { total?: number };
}

interface SearchResponse {
  results?: Partial<Record<'artists' | 'albums' | 'songs', Page>>;
}

/**
 * Apple Music, through MusicKit on the Web and the Apple Music API:
 * https://js-cdn.music.apple.com/musickit/v3/docs/index.html
 * https://developer.apple.com/documentation/applemusicapi
 *
 * Built from the documentation, without an account to try it on.
 */
export function createAppleMusicService(developerToken: string): MusicService {
  const session = createSession(developerToken);

  /**
   * Follows `next` to the end of a list.
   * https://developer.apple.com/documentation/applemusicapi/fetching-resources-by-page
   */
  async function readAll(
    firstPath: string,
    params: Params,
    { signal, onProgress }: ListOptions = {},
  ): Promise<Resource[]> {
    const items: Resource[] = [];
    let path: string | undefined = firstPath;
    while (path) {
      const page = (await session.request(path, {
        params: withoutRepeats(path, params),
        signal,
      })) as Page | undefined;
      // Failing is better than passing off part of a list as all of it.
      if (!page?.data) throw new MusicServiceError({ kind: 'unknown' });
      items.push(...page.data);
      onProgress?.(items.length, page.meta?.total);
      path = page.next;
    }
    return items;
  }

  return {
    getSignInState: session.getState,
    onSignInStateChange: session.onStateChange,
    signIn: session.signIn,
    signOut: session.signOut,

    // https://developer.apple.com/documentation/applemusicapi/search-for-catalog-resources-(by-type)
    async search(term, options) {
      const trimmed = term.trim();
      if (!trimmed) return { artists: [], albums: [], songs: [] };
      const response = (await session.request(`${CATALOG}/search`, {
        ...options,
        params: { term: trimmed, types: 'artists,albums,songs', limit: 25 },
      })) as SearchResponse | undefined;
      const results = response?.results;
      if (!results) throw new MusicServiceError({ kind: 'unknown' });
      return {
        artists: (results.artists?.data ?? []).map(toArtist),
        albums: (results.albums?.data ?? []).map(toAlbum),
        songs: (results.songs?.data ?? []).map(toSong),
      };
    },

    // https://developer.apple.com/documentation/applemusicapi/fetch-a-relationship-on-this-resource-by-name-5akdm
    async getArtistAlbums(artistId, options) {
      const path = `${CATALOG}/artists/${encodeURIComponent(artistId)}/albums`;
      return (await readAll(path, { limit: 100 }, options)).map(toAlbum);
    },

    // https://developer.apple.com/documentation/applemusicapi/fetch-a-relationship-on-this-resource-by-name-4hthr
    async getAlbumSongs(albumId, options) {
      const path = `${CATALOG}/albums/${encodeURIComponent(albumId)}/tracks`;
      const tracks = await readAll(path, {}, options);
      return tracks
        .filter(({ type }) => type === 'songs') // Not music videos.
        .map((track) => ({ ...toSong(track), albumId }));
    },

    // https://developer.apple.com/documentation/applemusicapi/artists/views-data.dictionary
    getRelatedSongs: (songs, max, random, options) =>
      findRelatedSongs(session, songs, max, random, options),

    // https://developer.apple.com/documentation/applemusicapi/get-all-library-playlists
    async getLibraryPlaylists(options) {
      return (await readAll(LIBRARY_PLAYLISTS, {}, options)).map(toPlaylist);
    },

    // https://developer.apple.com/documentation/applemusicapi/fetch-a-relationship-on-this-resource-by-name-5l22w
    async getPlaylistSongs(playlistId, options) {
      const playlist = `${LIBRARY_PLAYLISTS}/${encodeURIComponent(playlistId)}`;
      let hasFirstPage = false;
      const onProgress: ListOptions['onProgress'] = (...progress) => {
        hasFirstPage = true;
        options?.onProgress?.(...progress);
      };
      try {
        // Library songs have no ISRC, so ask for the catalogue song as well.
        const params = { limit: 100, include: 'catalog' };
        const tracks = await readAll(`${playlist}/tracks`, params, {
          ...options,
          onProgress,
        });
        return sortTracks(tracks);
      } catch (error) {
        if (hasFirstPage || statusOf(error) !== 404) throw error;
        // Apple may answer 404 for a playlist with nothing in it. If the
        // playlist itself is there, it is only empty.
        await session.request(playlist, options);
        return { songs: [], unavailable: [] };
      }
    },

    createPlaylist: (playlist) => savePlaylist(session, playlist),

    player: createApplePlayer(session),
  };
}

/** `next` may already carry some of the parameters. */
function withoutRepeats(path: string, params: Params): Params {
  const present = new URLSearchParams(path.split('?')[1]);
  return Object.fromEntries(
    Object.entries(params).filter(([name]) => !present.has(name)),
  );
}

function sortTracks(tracks: Resource[]): PlaylistSongs {
  const result: PlaylistSongs = { songs: [], unavailable: [] };
  for (const track of tracks) {
    const match = track.relationships?.catalog?.data?.[0];
    const playable = [match, track].find(
      (song) => song?.attributes?.playParams,
    );
    if (track.type === 'library-songs' && playable) {
      result.songs.push(toSong(playable));
    } else {
      const { name = '', artistName } = track.attributes ?? {};
      result.unavailable.push(
        artistName ? { title: name, artist: artistName } : { title: name },
      );
    }
  }
  return result;
}
