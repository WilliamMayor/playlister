import { MusicServiceError } from '../errors.ts';
import type { Album, Artist, Song } from '../types.ts';

const BASE_URL = 'https://itunes.apple.com';
const STORE = 'GB';

/** The most Apple returns. It ignores `offset`, so there is no next page. */
export const MAX_RESULTS = 200;

/** The parts we use. Apple leaves out what it doesn't know. */
export interface ItunesItem {
  wrapperType?: string;
  kind?: string;
  artistId?: number;
  artistName?: string;
  collectionId?: number;
  collectionName?: string;
  trackId?: number;
  trackName?: string;
  discNumber?: number;
  trackNumber?: number;
  trackCount?: number;
  trackTimeMillis?: number;
  releaseDate?: string;
  artworkUrl100?: string;
}

/**
 * Calls Apple's public iTunes Search API, which needs no key.
 *
 * Don't add `media=music`: on an iPhone, Apple then redirects to a `musics://`
 * address that fetch can't follow.
 */
export async function askItunes(
  path: 'search' | 'lookup',
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<ItunesItem[]> {
  const url = `${BASE_URL}/${path}?${new URLSearchParams({ ...params, country: STORE })}`;
  try {
    const response = await fetch(url, { signal: signal ?? null });
    // Over the limit, Apple sends a mixture of 429 and an empty 403.
    if (response.status === 429 || response.status === 403) {
      const seconds = Number(response.headers.get('Retry-After'));
      throw new MusicServiceError({
        kind: 'rate-limited',
        ...(seconds > 0 && { retryAfterSeconds: seconds }),
      });
    }
    if (!response.ok) throw new Error(`iTunes replied ${response.status}`);
    const body: { results?: unknown } | null = await response.json();
    if (!Array.isArray(body?.results)) {
      throw new Error('iTunes sent an unexpected reply');
    }
    return body.results;
  } catch (cause) {
    signal?.throwIfAborted();
    if (cause instanceof MusicServiceError) throw cause;
    if (!(cause instanceof TypeError)) {
      throw new MusicServiceError({ kind: 'unknown' }, { cause });
    }
    const kind = (await canReachItunes(url)) ? 'rate-limited' : 'offline';
    signal?.throwIfAborted();
    throw new MusicServiceError({ kind }, { cause });
  }
}

let reachCheck: Promise<boolean> | undefined;

/**
 * Apple's rate limit reply has no CORS header, so the browser hides it and
 * fetch fails just as it does offline. A `no-cors` request can't be read
 * either, but it succeeds if Apple replied at all. Calls that fail together
 * share one check, to not use up more of the limit.
 */
function canReachItunes(url: string): Promise<boolean> {
  reachCheck ??= fetch(url, { mode: 'no-cors' })
    .then(
      () => true,
      () => false,
    )
    .finally(() => {
      reachCheck = undefined;
    });
  return reachCheck;
}

export function toArtists(items: ItunesItem[]): Artist[] {
  return items.flatMap(({ wrapperType, artistId, artistName }) =>
    wrapperType === 'artist' && artistId && artistName
      ? [{ id: String(artistId), name: artistName }]
      : [],
  );
}

export function toAlbums(items: ItunesItem[]): Album[] {
  return items.flatMap((item) => {
    const { wrapperType, collectionId, collectionName, artistName } = item;
    if (wrapperType !== 'collection' || !collectionId || !collectionName) {
      return [];
    }
    const releaseYear = Number(item.releaseDate?.slice(0, 4));
    return [
      {
        id: String(collectionId),
        title: collectionName,
        artist: artistName ?? '',
        ...artwork(item),
        ...(releaseYear && { releaseYear }),
        ...(item.trackCount && { trackCount: item.trackCount }),
      },
    ];
  });
}

export function toSongs(items: ItunesItem[]): Song[] {
  return items.flatMap((item) => {
    const { kind, trackId, trackName, artistName } = item;
    if (kind !== 'song' || !trackId || !trackName) return [];
    return [
      {
        id: String(trackId),
        title: trackName,
        artist: artistName ?? '',
        ...(item.collectionId && { albumId: String(item.collectionId) }),
        ...(item.collectionName && { albumTitle: item.collectionName }),
        ...(item.discNumber && { discNumber: item.discNumber }),
        ...(item.trackNumber && { trackNumber: item.trackNumber }),
        ...(item.trackTimeMillis && { durationMs: item.trackTimeMillis }),
        ...artwork(item),
      },
    ];
  });
}

/** Apple serves other sizes at the same address. 100px looks blurry. */
function artwork({ artworkUrl100 }: ItunesItem) {
  if (!artworkUrl100) return {};
  return { artworkUrl: artworkUrl100.replace('100x100bb', '300x300bb') };
}
