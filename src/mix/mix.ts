import type { Song } from '../music/types.ts';
import { colourAlbums, hasAlbum, hueFromId } from '../picks/colours.ts';
import type { Pick as Picked } from '../picks/picks.ts';
import { type Duplicate, simplify } from '../shuffle/duplicates.ts';
import type { RandomSource } from '../shuffle/random.ts';
import {
  joinAlbums,
  type ShuffleMethod,
  shuffleSongs,
} from '../shuffle/shuffle.ts';
import { count } from '../ui/words.ts';
import { findCoverLabel, findLiveLabel } from './labels.ts';

/** What she chose to leave out of every mix. */
export interface LeaveOut {
  live: boolean;
  covers: boolean;
}

export const leaveNothingOut: LeaveOut = { live: false, covers: false };

/** A new song, which she didn't pick, and where it goes. */
export interface Added {
  song: Song;
  /** How many of her own songs come before it, including any that are off. */
  after: number;
}

/**
 * An order for her picks. It never changes: shuffling again makes another, and
 * turning a song on or off makes one with the same `songs`. Mixing in new songs
 * makes one with other `songs` but the same `hers`.
 */
export interface Mix {
  /** In the order shown, including any that are off. */
  songs: readonly Song[];
  /**
   * What is saved: the songs that are on, in the same order. The same list as
   * `songs` if they all are, and the same as before if nothing has changed.
   */
  on: readonly Song[];
  /** Only the songs she picked. The same list as `songs` if there are no others. */
  hers: readonly Song[];
  /** New songs mixed in with hers, in the order shown. */
  added: readonly Added[];
  /** The IDs of those. */
  newIds: ReadonlySet<string>;
  /** The IDs of songs she has turned off. */
  off: ReadonlySet<string>;
  /** Those that were off when this order was made, which it put at the end. */
  startedOff: readonly string[];
  /** Her songs, grouped by album. */
  albums: readonly (readonly Song[])[];
  /** Those groups with the new songs in, and then the new songs' own albums. */
  allAlbums: readonly (readonly Song[])[];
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
const noNewIds: ReadonlySet<string> = new Set();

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
  off: ReadonlySet<string> = new Set(),
): Mix {
  // Before removing repeats. Otherwise a live copy could stand in for the studio
  // one, then be left out itself.
  const { wanted, live, covers } = sortSongs(picked, leaveOut);
  let result = shuffleSongs(wanted, random, method, off);
  for (let tries = 1; tries < MAX_TRIES; tries++) {
    const isRepeat = isSameOrder(result.songs, previous?.on);
    if (!isRepeat && !isAsPicked(result.songs)) break;
    const next = shuffleSongs(wanted, random, method, off);
    if (isRepeat || !isSameOrder(next.songs, previous?.on)) result = next;
  }
  const places = new Map(previous?.songs.map(({ id }, index) => [id, index]));
  const placeOf = ({ id }: Song) => places.get(id) ?? places.size;
  const left = result.off.sort((a, b) => placeOf(a) - placeOf(b));
  const leftIds = left.map(({ id }) => id);
  const songs = left.length > 0 ? [...result.songs, ...left] : result.songs;
  const albums = result.albums.map((album) => album.songs);
  return {
    songs,
    hers: songs,
    added: [],
    newIds: noNewIds,
    on: result.songs,
    off: new Set(leftIds),
    startedOff: leftIds,
    albums,
    allAlbums: albums,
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
 * shuffled the same way. `previous` is a mix without new songs.
 */
export function updateMix(
  picked: readonly Song[],
  random: RandomSource,
  leaveOut: LeaveOut,
  method: ShuffleMethod,
  previous: Mix,
  off?: ReadonlySet<string>,
): Mix {
  const mix = shuffleMix(picked, random, leaveOut, method, previous, off);
  const before = new Set(previous.songs.map(({ id }) => id));
  const isSame =
    method === previous.method &&
    mix.songs.length === before.size &&
    mix.songs.every(({ id }) => before.has(id));
  if (!isSame) return mix;
  const { leaveOut: _, ...order } = previous;
  const { live, covers, duplicates, from } = mix;
  const kept = { ...order, leaveOut, live, covers, duplicates, from };
  return turnOff(kept, mix.off);
}

/**
 * Puts new songs among hers, with these ones off. Takes a mix without any, whose
 * order stays. The lists are those of `previous` if they would be the same.
 */
export function mixIn(
  own: Mix,
  added: readonly Added[],
  off: ReadonlySet<string>,
  previous?: Mix,
): Mix {
  if (added.length === 0) return own;
  const isSame = previous?.hers === own.songs && previous.added === added;
  const {
    songs,
    newIds,
    allAlbums,
    on,
    off: wasOff,
  } = isSame ? previous : interleave(own, added);
  const mix = { ...own, songs, added, newIds, allAlbums, on, off: wasOff };
  return turnOff(mix, new Set([...own.off, ...off]));
}

function interleave({ songs: hers, albums }: Mix, added: readonly Added[]) {
  const songs: Song[] = [];
  let taken = 0;
  for (const { song, after } of added) {
    songs.push(...hers.slice(taken, after), song);
    taken = after;
  }
  songs.push(...hers.slice(taken));
  const newSongs = added.map(({ song }) => song);
  return {
    songs,
    newIds: new Set(newSongs.map(({ id }) => id)),
    allAlbums: joinAlbums(albums, newSongs),
    on: songs,
    off: noNewIds,
  };
}

/** The same order with only these songs off, or `mix` itself if they are. */
export function turnOff(mix: Mix, ids: ReadonlySet<string>): Mix {
  const { songs } = mix;
  const off = new Set(songs.map(({ id }) => id).filter((id) => ids.has(id)));
  if (off.size === mix.off.size && [...off].every((id) => mix.off.has(id))) {
    return mix;
  }
  const on = off.size > 0 ? songs.filter(({ id }) => !off.has(id)) : songs;
  return { ...mix, on, off };
}

/** The IDs of a song in the mix and of its copies, which are off if it is. */
export function copyIds({ duplicates }: Mix, { id }: Song): string[] {
  const copies = duplicates.filter(({ duplicateOf }) => duplicateOf.id === id);
  return [id, ...copies.map(({ song }) => song.id)];
}

/**
 * Turns songs on or off to match her picks. A song that has just left them
 * stays as it was, because the mix she can see still has it.
 */
export function matchPicks(mix: Mix, picks: readonly Picked[]): Mix {
  const picked = new Map(picks.map(({ song, isOff }) => [song.id, isOff]));
  const off = new Set([...mix.off].filter((id) => !picked.has(id)));
  for (const [id, isOff] of picked) if (isOff) off.add(id);
  for (const { song, duplicateOf } of mix.duplicates) {
    if (off.has(song.id)) off.add(duplicateOf.id);
  }
  return turnOff(mix, off);
}

/**
 * Whether her choices left too few songs to mix. One song she picked by itself,
 * or several copies of it, doesn't count.
 */
export function hasTooFew({ songs, live, covers }: Mix): boolean {
  return songs.length < 2 && live.length + covers.length > 0;
}

/** For a mix with too few songs on to save, because she turned others off. */
export function tooFewOnWords({ on, off }: Mix): string | undefined {
  if (off.size === 0 || on.length >= 2) return undefined;
  const [only] = on;
  const now = only ? `Only “${only.title}” is on.` : 'Every song is off.';
  return `${now} A mix needs at least two songs.`;
}

function isSameOrder(songs: readonly Song[], others?: readonly Song[]) {
  return (
    others?.length === songs.length &&
    others.every(({ id }, index) => id === songs[index]?.id)
  );
}

/**
 * The hue of each song that has one, by ID. New songs don't use up a colour: one
 * on an album of hers has its colour, and the others go by their album's ID.
 */
export function mixHues({
  albums,
  allAlbums = albums,
}: Pick<Mix, 'albums'> & Partial<Pick<Mix, 'allAlbums'>>): ReadonlyMap<
  string,
  number
> {
  const { songs } = colourAlbums(albums);
  if (allAlbums === albums) return songs;
  const hues = new Map(songs);
  allAlbums.forEach((group, index) => {
    const known = songs.get(albums[index]?.[0]?.id ?? '');
    for (const { id, albumId } of group) {
      const hue = known ?? (albumId && hueFromId(albumId));
      if (!hues.has(id) && typeof hue === 'number') hues.set(id, hue);
    }
  });
  return hues;
}

/**
 * Her songs saved, grouped by album. An album with none left keeps its place, so
 * that the others keep their colours.
 */
export function savedAlbums({ albums, off }: Mix): Mix['albums'] {
  return withoutOff(albums, off).filter(
    (songs, index) => songs.length > 0 || albums[index]?.some(hasAlbum),
  );
}

function withoutOff(albums: Mix['albums'], off: ReadonlySet<string>) {
  return albums.map((songs) => songs.filter(({ id }) => !off.has(id)));
}

/** The fewest places between two songs from one album. Infinite if none has two. */
function smallestGap(songs: readonly Song[], albums: Mix['albums']): number {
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

/** What is true of the order with only these songs off. */
function describeSpacing(mix: Mix, off: ReadonlySet<string>) {
  const songs = mix.songs.filter(({ id }) => !off.has(id));
  const albums = withoutOff(mix.allAlbums, off);
  const largest = albums.reduce((a, b) => (b.length > a.length ? b : a), []);
  return {
    gap: smallestGap(songs, albums),
    albumCount: albums.filter(({ length }) => length > 0).length,
    largest: albums.indexOf(largest),
    isMostlyOne: largest.length * 2 > songs.length,
  };
}

/** Only promises what is true of this order, for the songs that are on. */
export function describeMix(mix: Mix): string {
  const off = mix.off.size;
  if (off > 0 && mix.on.length === 0) return 'Every song is turned off.';
  const words = [describeOrder(mix)];
  const added = mix.on.filter(({ id }) => mix.newIds.has(id)).length;
  if (added > 0) words.push(newWords(added));
  if (off > 0) {
    words.push(
      `${off.toLocaleString('en-GB')} more ${
        off === 1
          ? 'is turned off, so it won’t be saved.'
          : 'are turned off, so they won’t be saved.'
      }`,
    );
  }
  return words.join(' ');
}

export function newWords(count: number): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? 'is' : 'are'} new.`;
}

function describeOrder(mix: Mix): string {
  const total = count(mix.on.length, 'song');
  if (mix.on.length < 2) return `${total}.`;
  const { gap, albumCount, isMostlyOne } = describeSpacing(mix, mix.off);
  if (albumCount === 1) return `${total} from one album, mixed.`;
  if (gap === Number.POSITIVE_INFINITY) return `${total}, mixed.`;
  if (gap === 1) {
    const canSpread =
      mix.method === 'spread' &&
      !isMostlyOne &&
      describeSpacing(mix, new Set(mix.startedOff)).gap > 1;
    return `${total}, mixed.${canSpread ? ' Some from the same album are now together. Shuffle again to spread them out.' : ''}`;
  }
  return gap === 2
    ? `${total}. Songs from the same album are never next to each other.`
    : `${total}. Songs from the same album are always at least ${gap} apart.`;
}

/**
 * The album with so many of the songs that some had to go side by side. Spreading
 * songs out only does that to one with more than half of them. A completely
 * random order can do it to any album, so then there is none to name.
 *
 * Turning songs off can end this, but not start it: `describeMix` says instead
 * that shuffling again would help.
 */
export function crowdedAlbum(mix: Mix): string | undefined {
  if (mix.method === 'random') return undefined;
  const made = describeSpacing(mix, new Set(mix.startedOff));
  if (made.albumCount < 2 || made.gap > 1) return undefined;
  const now = describeSpacing(mix, mix.off);
  if (now.albumCount < 2 || now.gap > 1) return undefined;
  if (now.largest !== made.largest || !now.isMostlyOne) return undefined;
  return (
    mix.allAlbums[now.largest]?.find(({ albumTitle }) => albumTitle)
      ?.albumTitle ?? 'one album'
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
