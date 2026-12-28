import type { Album, Artist, Playlist, Song } from '../types.ts';

/**
 * What this app reads from Apple's responses. Attributes are all optional here,
 * because not every kind of item has them. Fields are described at
 * https://developer.apple.com/documentation/applemusicapi/songs/attributes-data.dictionary
 * and the matching pages for albums, librarysongs and libraryplaylists.
 */
export interface Resource {
  id: string;
  type?: string;
  attributes?: {
    name?: string;
    artistName?: string;
    albumName?: string;
    artwork?: { url?: string };
    discNumber?: number;
    durationInMillis?: number;
    isrc?: string;
    /** Missing when the item can't be played. */
    playParams?: unknown;
    releaseDate?: string;
    trackCount?: number;
    trackNumber?: number;
    url?: string;
  };
  relationships?: Partial<Record<'artists' | 'catalog', { data?: Resource[] }>>;
  views?: Partial<
    Record<'similar-artists' | 'top-songs', { data?: Resource[] }>
  >;
}

/** Pixels. Sharp at 200 CSS pixels on a phone's 3x screen. */
const ARTWORK_SIZE = 600;

function artworkUrl({ attributes }: Resource): string | undefined {
  return attributes?.artwork?.url
    ?.replace('{w}', String(ARTWORK_SIZE))
    .replace('{h}', String(ARTWORK_SIZE));
}

/** Songs name their album but only give its ID in their link. */
function albumIdFromUrl(url: string | undefined): string | undefined {
  return url?.match(/\/album\/(?:[^/?]+\/)?(\d+)(?:\?|$)/)?.[1];
}

/** Leaves out what Apple didn't send, instead of setting it to undefined. */
function withoutMissing<T extends object>(item: T): T {
  return Object.fromEntries(
    Object.entries(item).filter(([, value]) => value !== undefined),
  ) as T;
}

const nameOf = ({ attributes }: Resource) => attributes?.name ?? '';
const artistOf = ({ attributes }: Resource) => attributes?.artistName ?? '';

export function toArtist(resource: Resource): Artist {
  return { id: resource.id, name: nameOf(resource) };
}

export function toAlbum(resource: Resource): Album {
  const { releaseDate, trackCount } = resource.attributes ?? {};
  return withoutMissing({
    id: resource.id,
    title: nameOf(resource),
    artist: artistOf(resource),
    artworkUrl: artworkUrl(resource),
    // YYYY-MM-DD or YYYY.
    releaseYear: Number(releaseDate?.slice(0, 4)) || undefined,
    trackCount,
  });
}

export function toSong(resource: Resource): Song {
  const attributes = resource.attributes ?? {};
  return withoutMissing({
    id: resource.id,
    title: nameOf(resource),
    artist: artistOf(resource),
    albumId: albumIdFromUrl(attributes.url),
    albumTitle: attributes.albumName,
    discNumber: attributes.discNumber,
    trackNumber: attributes.trackNumber,
    isrc: attributes.isrc,
    durationMs: attributes.durationInMillis,
    artworkUrl: artworkUrl(resource),
    unavailable: attributes.playParams ? undefined : true,
  });
}

export function toPlaylist(resource: Resource): Playlist {
  return withoutMissing({
    id: resource.id,
    name: nameOf(resource),
    artworkUrl: artworkUrl(resource),
  });
}
