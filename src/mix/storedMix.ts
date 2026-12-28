import type { Song } from '../music/types.ts';
import { isRecord, isSong, isString } from '../picks/storedPicks.ts';
import type { Duplicate } from '../shuffle/duplicates.ts';
import { defaultMethod, type ShuffleMethod } from '../shuffle/shuffle.ts';
import {
  type Added,
  hasTooFew,
  type LeaveOut,
  leaveNothingOut,
  type Mix,
} from './mix.ts';
import type { KeptFailure, LastSave, MissingMusic } from './mixStore.ts';
import { type NewSongs, noNewSongs } from './newSongs.ts';

export type MixStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type StoredMissing = Omit<MissingMusic, 'state'>;

/** What a reload keeps. Which songs are off is kept with her picks. */
export interface StoredMix {
  usedNames: readonly string[];
  /** Without the new songs, which can be put back in. */
  mix?: Mix | undefined;
  newSongs: NewSongs;
  name: string;
  isNameTyped: boolean;
  /** Albums and playlists that were loading when she shuffled. */
  missing: readonly StoredMissing[];
  lastSave?: LastSave | undefined;
  failure?: KeptFailure | undefined;
}

/** Change this if what is stored changes shape. Older data is then ignored. */
const VERSION = 1;

/** See PICKS_KEY about these names. */
const MIX_KEY = 'playlister:mix:apple';
export const SAVING_KEY = 'playlister:saving:apple';

/** Kept apart from the mix, because they outlast it. */
const LEAVE_OUT_KEY = 'playlister:leave-out:apple';
const METHOD_KEY = 'playlister:shuffle-method:apple';
const WANTS_NEW_KEY = 'playlister:add-new:apple';

export function saveLeaveOut(
  storage: MixStorage | undefined,
  leaveOut: LeaveOut,
): void {
  try {
    storage?.setItem(LEAVE_OUT_KEY, JSON.stringify(leaveOut));
  } catch {
    // Full or blocked. Her choice still works until the page closes.
  }
}

/** Leaves nothing out if there is nothing stored, or it is damaged. */
export function loadLeaveOut(storage: MixStorage | undefined): LeaveOut {
  try {
    const data: unknown = JSON.parse(storage?.getItem(LEAVE_OUT_KEY) ?? 'null');
    return isLeaveOut(data) ? data : leaveNothingOut;
  } catch {
    return leaveNothingOut;
  }
}

export function saveMethod(
  storage: MixStorage | undefined,
  method: ShuffleMethod,
): void {
  try {
    storage?.setItem(METHOD_KEY, method);
  } catch {
    // As in saveLeaveOut.
  }
}

/** The default if there is nothing stored, or it is damaged. */
export function loadMethod(storage: MixStorage | undefined): ShuffleMethod {
  try {
    const method = storage?.getItem(METHOD_KEY);
    return isMethod(method) ? method : defaultMethod;
  } catch {
    return defaultMethod;
  }
}

export function saveWantsNew(
  storage: MixStorage | undefined,
  wantsNew: boolean,
): void {
  try {
    storage?.setItem(WANTS_NEW_KEY, String(wantsNew));
  } catch {
    // As in saveLeaveOut.
  }
}

export function loadWantsNew(storage: MixStorage | undefined): boolean {
  try {
    return storage?.getItem(WANTS_NEW_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveMix(
  storage: MixStorage | undefined,
  { mix, lastSave, ...rest }: StoredMix,
): void {
  const data = {
    version: VERSION,
    ...rest,
    mix: mix && {
      ...mix,
      hers: undefined,
      added: undefined,
      newIds: undefined,
      on: undefined,
      off: undefined,
      allAlbums: undefined,
      albums: albumsAsPlaces(mix),
    },
    lastSave: lastSave && { ...lastSave, albums: albumsAsPlaces(lastSave) },
  };
  try {
    storage?.setItem(MIX_KEY, JSON.stringify(data));
  } catch {
    // Full or blocked. The mix still works until the page closes.
  }
}

/** Undefined if there is nothing stored, or it is damaged. */
export function loadMix(
  storage: MixStorage | undefined,
): StoredMix | undefined {
  try {
    const text = storage?.getItem(MIX_KEY);
    return text ? readStored(JSON.parse(text)) : undefined;
  } catch {
    return undefined;
  }
}

/** The name of a playlist whose save had started when the page closed. */
export function loadSaving(
  storage: MixStorage | undefined,
): string | undefined {
  try {
    return storage?.getItem(SAVING_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function storeSaving(
  storage: MixStorage | undefined,
  name: string | undefined,
): void {
  try {
    if (name === undefined) storage?.removeItem(SAVING_KEY);
    else storage?.setItem(SAVING_KEY, name);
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
  const newSongs = (mix && readNewSongs(data.newSongs, mix)) ?? noNewSongs;
  return {
    usedNames,
    name,
    isNameTyped,
    missing,
    mix,
    newSongs,
    lastSave,
    failure,
  };
}

/** Undefined if there are none, as in mixes stored by earlier versions. */
function readNewSongs(data: unknown, { songs }: Mix): NewSongs | undefined {
  if (!isRecord(data)) return undefined;
  const { added, off, spares, unwanted, from, needsMore } = data;
  if (!isListOf(added, isAdded) || !isListOf(spares, isSong)) return undefined;
  if (!isListOf(off, isName) || !isListOf(unwanted, isName)) return undefined;
  if (from !== undefined && !isListOf(from, isName)) return undefined;
  if (typeof needsMore !== 'boolean') return undefined;
  const ids = new Set([...songs, ...added.map(({ song }) => song)].map(toId));
  const areInOrder = added.every(
    ({ after }, index) =>
      after >= (added[index - 1]?.after ?? 0) && after <= songs.length,
  );
  return areInOrder && ids.size === songs.length + added.length
    ? { added, off, spares, unwanted, from, needsMore }
    : undefined;
}

function readMix(data: unknown): Mix | undefined {
  if (!isRecord(data)) return undefined;
  const order = readOrder(data);
  // Mixes stored before she could leave songs out have none of the
  // next three, those from before she could choose a method have no method, and
  // those from before she could turn songs off have no `startedOff`.
  const {
    duplicates,
    from,
    live = [],
    covers = [],
    leaveOut = leaveNothingOut,
    method = defaultMethod,
    startedOff = [],
  } = data;
  if (!order || !isListOf(duplicates, isDuplicate)) return undefined;
  if (!isListOf(from, isName) || !isListOf(startedOff, isName)) {
    return undefined;
  }
  if (!isListOf(live, isSong) || !isListOf(covers, isSong)) return undefined;
  if (!isLeaveOut(leaveOut) || !isMethod(method)) return undefined;
  const choices = { leaveOut, method };
  const mix = {
    ...order,
    hers: order.songs,
    added: [],
    newIds: new Set<string>(),
    allAlbums: order.albums,
    on: order.songs,
    off: new Set<string>(),
    startedOff,
    duplicates,
    live,
    covers,
    ...choices,
    from,
  };
  return order.songs.length > 0 || hasTooFew(mix) ? mix : undefined;
}

function readLastSave(data: unknown): LastSave | undefined {
  if (!isRecord(data)) return undefined;
  const order = readOrder(data);
  const { name, newIds = [] } = data;
  if (!order || order.songs.length === 0 || !isName(name)) return undefined;
  if (!isListOf(newIds, isName)) return undefined;
  return { ...order, name, newIds };
}

function readOrder({ songs, albums }: Record<string, unknown>) {
  if (!isListOf(songs, isSong)) return undefined;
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
const toId = ({ id }: Song) => id;

function isAdded(value: unknown): value is Added {
  return isRecord(value) && isSong(value.song) && Number.isInteger(value.after);
}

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

function isLeaveOut(value: unknown): value is LeaveOut {
  return (
    isRecord(value) &&
    typeof value.live === 'boolean' &&
    typeof value.covers === 'boolean'
  );
}

function isMethod(value: unknown): value is ShuffleMethod {
  return value === 'spread' || value === 'random';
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
