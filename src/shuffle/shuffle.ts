import type { Song } from '../music/types.ts';
import {
  type DistinctSongs,
  removeDuplicates,
  simplify,
} from './duplicates.ts';
import { pickRandom, type RandomSource, shuffled } from './random.ts';

/*
 * The trade-off
 *
 * Spacing albums perfectly means playing them in rotation (A B C A B C), which
 * people soon notice. Shuffling purely at random puts songs from one album side
 * by side, which people don't believe is random. This sits between the two:
 *
 * - An album with 1 song in every N aims for one song every N places, but each
 *   can drift by up to LOOSENESS / 2 of that either way.
 * - Drifting never brings two of its songs closer than MIN_GAP of the ideal, so
 *   with 5 equal albums they are 3 or more places apart, where 5 is perfect.
 * - Tracks that are neighbours on an album have others from it between them, but
 *   not as many as possible, which would give odd tracks then even ones.
 *
 * Some mixes can't meet the last two in full. Those get the best of several
 * tries, and never put an album side by side if that can be avoided.
 */
const LOOSENESS = 0.9;
/** Three fifths, as a fraction so that rounding up is exact. */
const MIN_GAP = { top: 3, bottom: 5 };
const MAX_TRIES = 40;

/**
 * How to order songs: `spread` is Playlister's own way, which keeps related
 * songs apart, and `random` makes every order equally likely.
 */
export type ShuffleMethod = 'spread' | 'random';

export interface AlbumGroup {
  songs: Song[];
}

export interface ShuffledSongs extends DistinctSongs {
  /**
   * The songs that count as one album, in the order given. Use these instead of
   * grouping the result again: groups depend on the order songs come in.
   */
  albums: AlbumGroup[];
}

/**
 * Removes repeats and shuffles the rest, by default so the order feels random to
 * a person. Pass Math.random, or createRandom(seed) for an order that can be
 * repeated.
 */
export function shuffleSongs(
  songs: readonly Song[],
  random: RandomSource,
  method: ShuffleMethod = 'spread',
): ShuffledSongs {
  const distinct = removeDuplicates(songs);
  const groups = groupByAlbum(distinct.songs);
  if (method === 'random') {
    return {
      songs: shuffled(distinct.songs, random),
      duplicates: distinct.duplicates,
      albums: groups,
    };
  }
  // Shuffled so that ties don't depend on the order songs were added in.
  const albums = shuffled(groups, random);
  const queues = new Map(
    albums.map((album) => [album, orderTracks(album.songs, random).values()]),
  );
  const order = orderAlbums(albums, random).flatMap((album) => {
    const song = queues.get(album)?.next().value;
    return song ? [song] : [];
  });
  return { songs: order, duplicates: distinct.duplicates, albums: groups };
}

/**
 * A song with no album ID joins the album with the same title. If several share
 * it, such as "Greatest Hits", one with a song by the same artist is preferred.
 * If none has one, it joins the first: artists often vary within an album, and
 * keeping unrelated songs apart does less harm than putting an album together.
 *
 * A song with no album is a group of its own.
 */
export function groupByAlbum(songs: readonly Song[]): AlbumGroup[] {
  const groups: AlbumGroup[] = [];
  const addGroup = (song: Song) => {
    const group: AlbumGroup = { songs: [song] };
    groups.push(group);
    return group;
  };

  const byId = new Map<string, AlbumGroup>();
  const byTitle = new Map<string, AlbumGroup>();
  const byTitleAndArtist = new Map<string, AlbumGroup>();
  const titleAndArtist = (title: string, artist: string) =>
    JSON.stringify([title, simplify(artist)]);

  for (const song of songs) {
    if (!song.albumId) continue;
    let group = byId.get(song.albumId);
    if (group) group.songs.push(song);
    else {
      group = addGroup(song);
      byId.set(song.albumId, group);
    }
    const title = simplify(song.albumTitle ?? '');
    if (!title) continue;
    if (!byTitle.has(title)) byTitle.set(title, group);
    const key = titleAndArtist(title, song.artist);
    if (!byTitleAndArtist.has(key)) byTitleAndArtist.set(key, group);
  }

  for (const song of songs) {
    if (song.albumId) continue;
    const title = simplify(song.albumTitle ?? '');
    const group =
      byTitleAndArtist.get(titleAndArtist(title, song.artist)) ??
      byTitle.get(title);
    if (group) group.songs.push(song);
    else {
      const added = addGroup(song);
      if (title) byTitle.set(title, added);
    }
  }
  return groups;
}

/** Says which album each place in the list goes to. */
function orderAlbums(
  albums: readonly AlbumGroup[],
  random: RandomSource,
): AlbumGroup[] {
  const total = countSongs(albums);
  const dominant = albums.find(
    ({ songs }) => songs.length > Math.ceil(total / 2),
  );
  if (dominant) {
    const others = albums.filter((album) => album !== dominant);
    return breakUp(dominant, orderAlbums(others, random), random);
  }

  let best: SpreadResult = { order: [], shortfall: Number.POSITIVE_INFINITY };
  for (let attempt = 0; attempt < MAX_TRIES && best.shortfall > 0; attempt++) {
    // Less looseness makes the gaps easier to keep.
    const looseness = LOOSENESS * (1 - attempt / MAX_TRIES);
    const result = spreadAlbums(albums, total, looseness, random);
    if (result.shortfall < best.shortfall) best = result;
  }
  return best.order;
}

function countSongs(albums: readonly AlbumGroup[]): number {
  return albums.reduce((sum, { songs }) => sum + songs.length, 0);
}

/**
 * Splits an album too big to avoid sitting next to itself into runs as short as
 * possible, with one of the other songs between each.
 */
function breakUp(
  dominant: AlbumGroup,
  others: readonly AlbumGroup[],
  random: RandomSource,
): AlbumGroup[] {
  const runCount = others.length + 1;
  const shortest = Math.floor(dominant.songs.length / runCount);
  const longerRuns = dominant.songs.length % runCount;
  const runLengths = shuffled(
    Array.from({ length: runCount }, (_, index) =>
      index < longerRuns ? shortest + 1 : shortest,
    ),
    random,
  );
  return runLengths.flatMap((length, index) => [
    ...others.slice(index - 1, index),
    ...new Array<AlbumGroup>(length).fill(dominant),
  ]);
}

interface SpreadResult {
  order: AlbumGroup[];
  /** How far short of their smallest gaps songs fell, in places. */
  shortfall: number;
}

/**
 * Fills the list from the start, giving each place to the album whose next song
 * is due soonest. Needs every album to be at most half the list, rounded up,
 * and then never puts one side by side.
 */
function spreadAlbums(
  albums: readonly AlbumGroup[],
  total: number,
  looseness: number,
  random: RandomSource,
): SpreadResult {
  const states = albums.map((album) => {
    const count = album.songs.length;
    const spacing = total / count;
    const start = random();
    const dueAt = (index: number) =>
      (start + index + looseness * (random() - 0.5)) * spacing;
    return {
      album,
      left: count,
      minGap: Math.ceil((total * MIN_GAP.top) / (count * MIN_GAP.bottom)),
      lastPlace: Number.NEGATIVE_INFINITY,
      dueAt,
      due: dueAt(0),
    };
  });
  type State = (typeof states)[number];

  const order: AlbumGroup[] = [];
  let shortfall = 0;
  for (let place = 0; place < total; place++) {
    const shortBy = ({ lastPlace, minGap }: State) =>
      Math.max(0, minGap - (place - lastPlace));
    let next: State | undefined;
    for (const state of states) {
      if (state.left === 0 || state.lastPlace === place - 1) continue;
      // More than half of what is left: any later and it would have to sit next
      // to itself.
      if (state.left * 2 > total - place) {
        next = state;
        break;
      }
      const difference = next ? shortBy(state) - shortBy(next) : -1;
      if (difference < 0 || (difference === 0 && next && state.due < next.due))
        next = state;
    }
    if (!next) break; // Unreachable while no album is over half the list.
    shortfall += shortBy(next);
    order.push(next.album);
    next.lastPlace = place;
    next.left--;
    next.due = next.dueAt(next.album.songs.length - next.left);
  }
  return { order, shortfall };
}

/** Orders one album's songs, keeping neighbouring tracks apart. */
function orderTracks(songs: readonly Song[], random: RandomSource): Song[] {
  const neighbours = findNeighbours(songs);
  let best: Song[] = [];
  let fewestClashes = Number.POSITIVE_INFINITY;
  // How many of the album's songs apart neighbours should be.
  let distance = Math.min(4, Math.max(2, Math.floor(songs.length / 4)));
  for (; distance >= 2; distance--) {
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const { order, clashes } = tryTrackOrder(
        songs,
        neighbours,
        distance,
        random,
      );
      if (clashes === 0) return order;
      if (distance === 2 && clashes < fewestClashes) {
        best = order;
        fewestClashes = clashes;
      }
    }
  }
  return best;
}

type Neighbours = ReadonlyMap<Song, readonly Song[]>;

function tryTrackOrder(
  songs: readonly Song[],
  neighbours: Neighbours,
  distance: number,
  random: RandomSource,
): { order: Song[]; clashes: number } {
  const left = new Set(songs);
  const order: Song[] = [];
  let clashes = 0;
  while (left.size > 0) {
    const tooSoon = new Set(
      order.slice(1 - distance).flatMap((song) => neighbours.get(song) ?? []),
    );
    const allowed = [...left].filter((song) => !tooSoon.has(song));
    if (allowed.length === 0) clashes++;
    const song = pickRandom(allowed.length > 0 ? allowed : [...left], random);
    if (!song) break;
    order.push(song);
    left.delete(song);
  }
  return { order, clashes };
}

/** Pairs up songs that play one after the other on their album. */
function findNeighbours(songs: readonly Song[]): Neighbours {
  const neighbours = new Map<Song, Song[]>(songs.map((song) => [song, []]));
  const disc = (song: Song) => song.discNumber ?? 1;
  const track = (song: Song) => song.trackNumber ?? 0;
  const inOrder = songs
    .filter(({ trackNumber }) => trackNumber !== undefined)
    .sort((a, b) => disc(a) - disc(b) || track(a) - track(b));
  inOrder.forEach((song, index) => {
    const next = inOrder[index + 1];
    if (!next) return;
    const follows =
      disc(next) === disc(song)
        ? track(next) - track(song) <= 1
        : // Without the disc's length, assume this is its last track.
          disc(next) === disc(song) + 1 && track(next) === 1;
    if (!follows) return;
    neighbours.get(song)?.push(next);
    neighbours.get(next)?.push(song);
  });
  return neighbours;
}
