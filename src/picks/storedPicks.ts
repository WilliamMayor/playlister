import type { MusicMode } from '../music/service.ts';
import type { Song } from '../music/types.ts';
import {
  type KnownAlbum,
  noPicks,
  type Pick,
  type Picks,
  pickedIds,
} from './picks.ts';

export type PicksStorage = globalThis.Pick<Storage, 'getItem' | 'setItem'>;

/** Change this if what is stored changes shape. Older data is then ignored. */
const VERSION = 1;

/** Separate for each mode, because song IDs mean nothing in the other one. */
export function storageKey(mode: MusicMode): string {
  return `playlister:picks:${mode}`;
}

export function savePicks(
  storage: PicksStorage | undefined,
  mode: MusicMode,
  { items, albums }: Picks,
): void {
  const picked = pickedIds({ items, albums });
  const inUse = [...albums].filter(([, { songIds }]) =>
    songIds.some((id) => picked.has(id)),
  );
  const text = JSON.stringify({ version: VERSION, items, albums: inUse });
  try {
    storage?.setItem(storageKey(mode), text);
  } catch {
    // Full or blocked. Her picks still work until the page closes.
  }
}

/** Starts empty if there is nothing stored, or it is damaged. */
export function loadPicks(
  storage: PicksStorage | undefined,
  mode: MusicMode,
): Picks {
  try {
    const text = storage?.getItem(storageKey(mode));
    return (text && readPicks(JSON.parse(text))) || noPicks;
  } catch {
    return noPicks;
  }
}

function readPicks(data: unknown): Picks | undefined {
  if (!isRecord(data) || data.version !== VERSION) return undefined;
  const { items, albums } = data;
  if (!Array.isArray(items) || !items.every(isPick)) return undefined;
  if (!Array.isArray(albums) || !albums.every(isAlbumEntry)) return undefined;
  const distinct = new Map(items.map((item) => [item.song.id, item]));
  return { items: [...distinct.values()], albums: new Map(albums) };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export const isString = (value: unknown) => typeof value === 'string';
const isOptionalString = (value: unknown) =>
  value === undefined || typeof value === 'string';
const isOptionalNumber = (value: unknown) =>
  value === undefined || typeof value === 'number';

function isPick(value: unknown): value is Pick {
  if (!isRecord(value) || !isSong(value.song)) return false;
  const { playlist } = value;
  return (
    playlist === undefined ||
    (isRecord(playlist) && isString(playlist.id) && isString(playlist.name))
  );
}

export function isSong(value: unknown): value is Song {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.artist) &&
    isOptionalString(value.albumId) &&
    isOptionalString(value.albumTitle) &&
    isOptionalString(value.isrc) &&
    isOptionalString(value.artworkUrl) &&
    isOptionalNumber(value.discNumber) &&
    isOptionalNumber(value.trackNumber) &&
    isOptionalNumber(value.durationMs)
  );
}

function isAlbumEntry(value: unknown): value is [string, KnownAlbum] {
  if (!Array.isArray(value) || !isString(value[0])) return false;
  const album: unknown = value[1];
  return (
    isRecord(album) &&
    isString(album.title) &&
    Array.isArray(album.songIds) &&
    album.songIds.every(isString) &&
    (album.unplayable === undefined ||
      (Array.isArray(album.unplayable) && album.unplayable.every(isString)))
  );
}
