import type { MusicMode } from '../music/service.ts';
import type { Song } from '../music/types.ts';
import { isRecord, isSong, isString } from '../picks/storedPicks.ts';
import type { Duplicate } from '../shuffle/duplicates.ts';
import type { Mix } from './mix.ts';
import type { KeptFailure, LastSave, MissingMusic } from './mixStore.ts';

export type MixStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type StoredMissing = Omit<MissingMusic, 'state'>;

/** What a reload keeps. */
export interface StoredMix {
  usedNames: readonly string[];
  mix?: Mix | undefined;
  name: string;
  isNameTyped: boolean;
  /** Albums and playlists that were loading when she shuffled. */
  missing: readonly StoredMissing[];
  lastSave?: LastSave | undefined;
  failure?: KeptFailure | undefined;
}

/** Change this if what is stored changes shape. Older data is then ignored. */
const VERSION = 1;

/** Separate for each mode, as her picks are. */
const mixKey = (mode: MusicMode) => `playlister:mix:${mode}`;
export const savingKey = (mode: MusicMode) => `playlister:saving:${mode}`;

export function saveMix(
  storage: MixStorage | undefined,
  mode: MusicMode,
  { mix, lastSave, ...rest }: StoredMix,
): void {
  const data = {
    version: VERSION,
    ...rest,
    mix: mix && { ...mix, albums: albumsAsPlaces(mix) },
    lastSave: lastSave && { ...lastSave, albums: albumsAsPlaces(lastSave) },
  };
  try {
    storage?.setItem(mixKey(mode), JSON.stringify(data));
  } catch {
    // Full or blocked. The mix still works until the page closes.
  }
}

/** Undefined if there is nothing stored, or it is damaged. */
export function loadMix(
  storage: MixStorage | undefined,
  mode: MusicMode,
): StoredMix | undefined {
  try {
    const text = storage?.getItem(mixKey(mode));
    return text ? readStored(JSON.parse(text)) : undefined;
  } catch {
    return undefined;
  }
}

/** The name of a playlist whose save had started when the page closed. */
export function loadSaving(
  storage: MixStorage | undefined,
  mode: MusicMode,
): string | undefined {
  try {
    return storage?.getItem(savingKey(mode)) || undefined;
  } catch {
    return undefined;
  }
}

export function storeSaving(
  storage: MixStorage | undefined,
  mode: MusicMode,
  name: string | undefined,
): void {
  try {
    if (name === undefined) storage?.removeItem(savingKey(mode));
    else storage?.setItem(savingKey(mode), name);
  } catch {
    // Without it, a page closed mid-save goes unnoticed. Saving still works.
  }
}

/** Places in the order take far less room than the songs again. */
function albumsAsPlaces({
  songs,
  albums,
}: Pick<Mix, 'songs' | 'albums'>): number[][] {
  const places = new Map(songs.map(({ id }, index) => [id, index]));
  return albums.map((album) => album.flatMap(({ id }) => places.get(id) ?? []));
}

function readStored(data: unknown): StoredMix | undefined {
  if (!isRecord(data) || data.version !== VERSION) return undefined;
  const { usedNames, name, isNameTyped, missing } = data;
  if (!isListOf(usedNames, isName) || !isName(name)) return undefined;
  if (typeof isNameTyped !== 'boolean') return undefined;
  if (!isListOf(missing, isMissing)) return undefined;
  const mix = data.mix === undefined ? undefined : readMix(data.mix);
  const lastSave =
    data.lastSave === undefined ? undefined : readLastSave(data.lastSave);
  const failure = isKeptFailure(data.failure) ? data.failure : undefined;
  return { usedNames, name, isNameTyped, missing, mix, lastSave, failure };
}

function readMix(data: unknown): Mix | undefined {
  if (!isRecord(data)) return undefined;
  const order = readOrder(data);
  const { duplicates, from } = data;
  if (!order || !isListOf(duplicates, isDuplicate)) return undefined;
  if (!isListOf(from, isName)) return undefined;
  return { ...order, duplicates, from };
}

function readLastSave(data: unknown): LastSave | undefined {
  if (!isRecord(data)) return undefined;
  const order = readOrder(data);
  const { name, simulated } = data;
  if (!order || !isName(name) || typeof simulated !== 'boolean') {
    return undefined;
  }
  return { ...order, name, simulated };
}

function readOrder({ songs, albums }: Record<string, unknown>) {
  if (!isListOf(songs, isSong) || songs.length === 0) return undefined;
  const isPlace = (value: unknown): value is number =>
    typeof value === 'number' && songs[value] !== undefined;
  const isAlbum = (value: unknown) => isListOf(value, isPlace);
  if (!isListOf(albums, isAlbum as (value: unknown) => value is number[])) {
    return undefined;
  }
  const grouped = albums.map((places) =>
    places.map((place) => songs[place] as Song),
  );
  return { songs, albums: grouped };
}

const isName = (value: unknown): value is string => isString(value);

function isListOf<T>(
  value: unknown,
  isItem: (item: unknown) => item is T,
): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}

function isMissing(value: unknown): value is StoredMissing {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    typeof value.isPlaylist === 'boolean'
  );
}

function isDuplicate(value: unknown): value is Duplicate {
  return isRecord(value) && isSong(value.song) && isSong(value.duplicateOf);
}

function isKeptFailure(value: unknown): value is KeptFailure {
  if (!isRecord(value) || !isString(value.name)) return false;
  if (value.kind === 'save-unconfirmed') return true;
  return (
    value.kind === 'partial-save' &&
    isString(value.nextName) &&
    typeof value.saved === 'number' &&
    typeof value.total === 'number'
  );
}
