import type { Song } from '../music/types.ts';
import { colourAlbums } from '../picks/colours.ts';
import { type Duplicate, simplify } from '../shuffle/duplicates.ts';
import type { RandomSource } from '../shuffle/random.ts';
import { type ShuffleMethod, shuffleSongs } from '../shuffle/shuffle.ts';
import { count } from '../ui/words.ts';
import { findCoverLabel, findLiveLabel } from './labels.ts';

/** What she chose to leave out of every mix. */
export interface LeaveOut {
  live: boolean;
  covers: boolean;
}

export const leaveNothingOut: LeaveOut = { live: false, covers: false };

/** An order for her picks. It never changes: shuffling again makes another. */
export interface Mix {
  /** In the order shown, which is the order saved. */
  songs: readonly Song[];
  /** The same songs, grouped by album. */
  albums: readonly (readonly Song[])[];
  duplicates: readonly Duplicate[];
  /** Left out because they are labelled live, in the order picked. */
  live: readonly Song[];
  /** Left out because they are labelled as covers, and not in `live`. */
  covers: readonly Song[];
  /** The choices it was made with. */
  leaveOut: LeaveOut;
  method: ShuffleMethod;
  /** The IDs of every pick it was made from, songs left out included. */
  from: readonly string[];
}

const MAX_TRIES = 20;

/**
 * Tries not to give the order of `previous`, nor the one the songs came in,
 * which for a playlist is the order it plays in now. Two songs only have two
 * orders, so then `previous` matters more.
 */
export function shuffleMix(
  picked: readonly Song[],
  random: RandomSource,
  leaveOut: LeaveOut,
  method: ShuffleMethod,
  previous?: Mix,
): Mix {
  // Before removing repeats. Otherwise a live copy could stand in for the studio
  // one, then be left out itself.
  const { wanted, live, covers } = sortSongs(picked, leaveOut);
  let result = shuffleSongs(wanted, random, method);
  for (let tries = 1; tries < MAX_TRIES; tries++) {
    const isRepeat = isSameOrder(result.songs, previous?.songs);
    if (!isRepeat && !isAsPicked(result.songs)) break;
    const next = shuffleSongs(wanted, random, method);
    if (isRepeat || !isSameOrder(next.songs, previous?.songs)) result = next;
  }
  return {
    songs: result.songs,
    albums: result.albums.map(({ songs }) => songs),
    duplicates: result.duplicates,
    live,
    covers,
    leaveOut,
    method,
    from: picked.map(({ id }) => id),
  };

  function isAsPicked(songs: readonly Song[]) {
    const kept = new Set(songs.map(({ id }) => id));
    return isSameOrder(
      songs,
      picked.filter(({ id }) => kept.has(id)),
    );
  }
}

function sortSongs(picked: readonly Song[], leaveOut: LeaveOut) {
  const wanted: Song[] = [];
  const live: Song[] = [];
  const covers: Song[] = [];
  for (const song of picked) {
    if (leaveOut.live && findLiveLabel(song)) live.push(song);
    else if (leaveOut.covers && findCoverLabel(song)) covers.push(song);
    else wanted.push(song);
  }
  return { wanted, live, covers };
}

/**
 * Like `shuffleMix`, but keeps the order if the same songs would be in it,
 * shuffled the same way.
 */
export function updateMix(
  picked: readonly Song[],
  random: RandomSource,
  leaveOut: LeaveOut,
  method: ShuffleMethod,
  previous: Mix,
): Mix {
  const mix = shuffleMix(picked, random, leaveOut, method, previous);
  const before = new Set(previous.songs.map(({ id }) => id));
  const isSame =
    method === previous.method &&
    mix.songs.length === before.size &&
    mix.songs.every(({ id }) => before.has(id));
  const { songs, albums } = previous;
  return isSame ? { ...mix, songs, albums } : mix;
}

/**
 * Whether her choices left too few songs to mix. One song she picked by itself,
 * or several copies of it, doesn't count.
 */
export function hasTooFew({ songs, live, covers }: Mix): boolean {
  return songs.length < 2 && live.length + covers.length > 0;
}

function isSameOrder(songs: readonly Song[], others?: readonly Song[]) {
  return (
    others?.length === songs.length &&
    others.every(({ id }, index) => id === songs[index]?.id)
  );
}

/** The hue of each song that has one, by ID. */
export function mixHues({
  albums,
}: Pick<Mix, 'albums'>): ReadonlyMap<string, number> {
  return colourAlbums(albums).songs;
}

/** The fewest places between two songs from one album. Infinite if none has two. */
function smallestGap({ songs, albums }: Mix): number {
  const places = new Map(songs.map(({ id }, index) => [id, index]));
  let smallest = Number.POSITIVE_INFINITY;
  for (const album of albums) {
    const inOrder = album
      .map(({ id }) => places.get(id) ?? 0)
      .sort((a, b) => a - b);
    inOrder.slice(1).forEach((place, index) => {
      smallest = Math.min(smallest, place - (inOrder[index] ?? 0));
    });
  }
  return smallest;
}

/** Only promises what is true of this order. */
export function describeMix(mix: Mix): string {
  const total = count(mix.songs.length, 'song');
  if (mix.songs.length < 2) return `${total}.`;
  if (mix.albums.length === 1) return `${total} from one album, mixed.`;
  const gap = smallestGap(mix);
  if (gap === 1 || gap === Number.POSITIVE_INFINITY) return `${total}, mixed.`;
  return gap === 2
    ? `${total}. Songs from the same album are never next to each other.`
    : `${total}. Songs from the same album are always at least ${gap} apart.`;
}

/**
 * The album with so many of the songs that some had to go side by side. Spreading
 * songs out only does that to one with more than half of them. A completely
 * random order can do it to any album, so then there is none to name.
 */
export function crowdedAlbum(mix: Mix): string | undefined {
  if (mix.method === 'random') return undefined;
  if (mix.albums.length < 2 || smallestGap(mix) > 1) return undefined;
  const largest = mix.albums.reduce((a, b) => (b.length > a.length ? b : a));
  return (
    largest.find(({ albumTitle }) => albumTitle)?.albumTitle ?? 'one album'
  );
}

/**
 * Why a repeat was left out, and which copy went. It says "more than once", not
 * "twice", because each copy left out has its own line.
 */
export function describeRepeat({ song, duplicateOf: kept }: Duplicate): string {
  const [why, copy] = explainRepeat(song, kept);
  return `“${song.title}” ${why}. Left out ${copy}.`;
}

function explainRepeat(left: Song, kept: Song): [why: string, copy: string] {
  const picked = 'was in your picks more than once';
  const album = left.albumTitle;
  // Such as one labelled "(Remastered)". The lines below give one title for both.
  if (simplify(left.title) !== simplify(kept.title)) {
    const on = kept.albumTitle ? ` on ${kept.albumTitle}` : '';
    return [
      `is the same song as “${kept.title}”${on}`,
      album && album !== kept.albumTitle
        ? `the one on ${album}`
        : `“${left.title}”`,
    ];
  }
  if (album && kept.albumTitle && album !== kept.albumTitle) {
    return [
      `is on both ${kept.albumTitle} and ${album}`,
      `the one on ${album}`,
    ];
  }
  if (left.albumId && kept.albumId) {
    if (left.albumId === kept.albumId) {
      return isSamePlace(left, kept)
        ? [picked, 'one']
        : [`is on ${album ?? 'one album'} more than once`, place(left, kept)];
    }
    if (album && kept.albumTitle) {
      return [`is on two albums called ${album}`, place(left, kept)];
    }
  }
  if (!album) return [picked, 'one'];
  if (!kept.albumTitle) return [picked, `the one on ${album}`];
  // One name, but no IDs to show whether it is one track or two.
  return areDifferent(left.trackNumber, kept.trackNumber) ||
    areDifferent(left.discNumber, kept.discNumber)
    ? [`is on ${album} more than once`, place(left, kept)]
    : [picked, 'one'];
}

/** Where the copy left out is on its album, if that tells it from the other. */
function place(left: Song, kept: Song): string {
  if (left.trackNumber === undefined) return 'one';
  if (areDifferent(left.discNumber, kept.discNumber)) {
    return `disc ${left.discNumber}, track ${left.trackNumber}`;
  }
  return left.trackNumber === kept.trackNumber
    ? 'one'
    : `track ${left.trackNumber}`;
}

function isSamePlace(a: Song, b: Song): boolean {
  return (
    a.trackNumber !== undefined &&
    a.trackNumber === b.trackNumber &&
    !areDifferent(a.discNumber, b.discNumber)
  );
}

/** False if either is missing, as they could be the same. */
function areDifferent(a: number | undefined, b: number | undefined): boolean {
  return a !== undefined && b !== undefined && a !== b;
}
