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
 * - Songs by one artist are not side by side, whatever albums they are from. It
 *   goes no further: an artist can be back after one other song.
 *
 * Some mixes can't meet the last three in full. Those get the best of several
 * tries, and never put an album side by side if that can be avoided. Album gaps
 * come before artists. An artist with more than half the songs has to repeat, so
 * those repeats are spread out instead of being left for the end.
 *
 * Artists match only if their whole names do, so "Queen" can still play next to
 * "Queen & David Bowie".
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

export const defaultMethod: ShuffleMethod = 'spread';

export interface AlbumGroup {
  songs: Song[];
}

export interface ShuffledSongs extends DistinctSongs {
  /** Those turned off, which aren't in `songs`. In the order given. */
  off: Song[];
  /**
   * The songs that count as one album, in the order given, with any that are
   * off. Use these instead of grouping the result again: groups depend on the
   * order songs come in.
   */
  albums: AlbumGroup[];
}

/**
 * Removes repeats and shuffles the rest, by default so the order feels random to
 * a person. Pass Math.random, or createRandom(seed) for an order that can be
 * repeated. A song is off if `off` has its ID, or that of any copy of it.
 */
export function shuffleSongs(
  songs: readonly Song[],
  random: RandomSource,
  method: ShuffleMethod = defaultMethod,
  off: ReadonlySet<string> = new Set(),
): ShuffledSongs {
  const { songs: distinct, duplicates } = removeDuplicates(songs);
  const albums = groupByAlbum(distinct);
  const left = new Set([
    ...distinct.filter(({ id }) => off.has(id)),
    ...duplicates
      .filter(({ song }) => off.has(song.id))
      .map(({ duplicateOf }) => duplicateOf),
  ]);
  const isOn = (song: Song) => !left.has(song);
  return {
    songs:
      method === 'random'
        ? shuffled(distinct.filter(isOn), random)
        : spreadOut(
            albums
              .map((album) => ({ songs: album.songs.filter(isOn) }))
              .filter((album) => album.songs.length > 0),
            random,
          ),
    off: distinct.filter((song) => left.has(song)),
    duplicates,
    albums,
  };
}

function spreadOut(groups: readonly AlbumGroup[], random: RandomSource) {
  // Shuffled so that ties don't depend on the order songs were added in.
  const albums = shuffled(groups, random);
  const artists: Artists = new Map(
    groups.flatMap(({ songs }) =>
      songs.map((song) => [song, simplify(song.artist)]),
    ),
  );
  const queues = albums.map(({ songs }) => orderTracks(songs, artists, random));
  return mergeAlbums(queues, artists, random);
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

/**
 * Adds songs to groups made already, which keep their places and come first. A
 * song with no album ID, or whose album has none, goes by title.
 */
export function joinAlbums(
  groups: readonly (readonly Song[])[],
  songs: readonly Song[],
): (readonly Song[])[] {
  const joined = groups.map((group) => [...group]);
  const byId = new Map<string, Song[]>();
  const byTitle = new Map<string, Song[]>();
  const byTitleWithoutId = new Map<string, Song[]>();
  const note = (map: Map<string, Song[]>, key: string, group: Song[]) => {
    if (key && !map.has(key)) map.set(key, group);
  };
  const noteAll = ({ albumId, albumTitle }: Song, group: Song[]) => {
    const title = simplify(albumTitle ?? '');
    note(byTitle, title, group);
    if (albumId) note(byId, albumId, group);
    else note(byTitleWithoutId, title, group);
  };
  for (const group of joined) for (const song of group) noteAll(song, group);
  for (const song of songs) {
    const title = simplify(song.albumTitle ?? '');
    let group = song.albumId
      ? (byId.get(song.albumId) ?? byTitleWithoutId.get(title))
      : byTitle.get(title);
    if (group) group.push(song);
    else {
      group = [song];
      joined.push(group);
    }
    noteAll(song, group);
  }
  return joined;
}

/** Each song's artist, written so that the same name always matches. */
type Artists = ReadonlyMap<Song, string>;

/** One album's songs, in the order they will play. */
type Queue = readonly Song[];

/** Makes one list of all the albums, keeping each one's songs in order. */
function mergeAlbums(
  queues: readonly Queue[],
  artists: Artists,
  random: RandomSource,
): Song[] {
  const songs = queues.flat();
  const total = songs.length;
  const dominant = queues.find(({ length }) => length > Math.ceil(total / 2));
  if (dominant) {
    const others = queues.filter((queue) => queue !== dominant);
    const between = mergeAlbums(others, artists, random);
    return breakUp(dominant, between, artists, random);
  }

  const fewestRepeats = findFewestRepeats(songs, artists);
  let best: SpreadResult = {
    order: [],
    shortfall: Number.POSITIVE_INFINITY,
    repeats: Number.POSITIVE_INFINITY,
  };
  let looseness = LOOSENESS;
  let avoidRepeats = true;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const result = spreadAlbums(
      queues,
      artists,
      avoidRepeats,
      looseness,
      random,
    );
    if (
      result.shortfall < best.shortfall ||
      (result.shortfall === best.shortfall && result.repeats < best.repeats)
    )
      best = result;
    if (best.shortfall === 0 && best.repeats <= fewestRepeats) break;
    // Less looseness makes the gaps easier to keep. So can ignoring artists, so
    // that is tried every other time.
    if (result.shortfall > 0) {
      looseness -= LOOSENESS / MAX_TRIES;
      avoidRepeats = !avoidRepeats;
    } else avoidRepeats = true;
  }
  return best.order;
}

function countByArtist(
  songs: readonly Song[],
  artists: Artists,
): Map<string | undefined, number> {
  const counts = new Map<string | undefined, number>();
  for (const song of songs) {
    const artist = artists.get(song);
    counts.set(artist, (counts.get(artist) ?? 0) + 1);
  }
  return counts;
}

/** The fewest repeats any order could have, ignoring albums. */
function findFewestRepeats(songs: readonly Song[], artists: Artists): number {
  const most = Math.max(0, ...countByArtist(songs, artists).values());
  return Math.max(0, most * 2 - songs.length - 1);
}

/** How many songs follow one by the same artist. */
function countRepeats(songs: readonly Song[], artists: Artists): number {
  return songs.filter((song, index) => {
    const previous = songs[index - 1];
    return previous && artists.get(previous) === artists.get(song);
  }).length;
}

/**
 * Says whether playing an artist next means more repeats than there need to be,
 * given how many songs each has left out of `left`.
 */
function findRepeats(
  artistLeft: ReadonlyMap<string | undefined, number>,
  left: number,
  lastArtist: string | undefined,
): (artist: string | undefined) => boolean {
  for (const [crowded, count] of artistLeft) {
    if (count * 2 <= left) continue;
    // With over half of what is left, they need every other place or more. Once
    // they have just played, a repeat is due sooner or later.
    return (artist) => crowded !== lastArtist && artist !== crowded;
  }
  return (artist) => artist === lastArtist;
}

/**
 * Splits an album too big to avoid sitting next to itself into runs as short as
 * possible, with one of the other songs between each. If it is a compilation,
 * tries other track orders until its artists are apart from those songs too.
 */
function breakUp(
  dominant: Queue,
  others: readonly Song[],
  artists: Artists,
  random: RandomSource,
): Song[] {
  const runCount = others.length + 1;
  const shortest = Math.floor(dominant.length / runCount);
  const longerRuns = dominant.length % runCount;
  const runLengths = shuffled(
    Array.from({ length: runCount }, (_, index) =>
      index < longerRuns ? shortest + 1 : shortest,
    ),
    random,
  );
  const fewestRepeats = findFewestRepeats([...dominant, ...others], artists);
  let best: Song[] = [];
  let repeats = Number.POSITIVE_INFINITY;
  let queue = dominant;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    if (attempt > 0) queue = orderTracks(dominant, artists, random);
    let used = 0;
    const order = runLengths.flatMap((length, index) => {
      const run = queue.slice(used, used + length);
      used += length;
      return [...others.slice(index - 1, index), ...run];
    });
    const found = countRepeats(order, artists);
    if (found < repeats) {
      best = order;
      repeats = found;
    }
    if (repeats <= fewestRepeats) break;
  }
  return best;
}

interface SpreadResult {
  order: Song[];
  /** How far short of their smallest gaps songs fell, in places. */
  shortfall: number;
  /** How many songs follow one by the same artist. */
  repeats: number;
}

/**
 * Fills the list from the start, giving each place to the album whose next song
 * is due soonest, if asked out of those that don't repeat an artist. Needs every
 * album to be at most half the list, rounded up, and then never puts one side by
 * side.
 */
function spreadAlbums(
  queues: readonly Queue[],
  artists: Artists,
  avoidRepeats: boolean,
  looseness: number,
  random: RandomSource,
): SpreadResult {
  const songs = queues.flat();
  const total = songs.length;
  const artistLeft = countByArtist(songs, artists);
  const states = queues.map((queue) => {
    const count = queue.length;
    const spacing = total / count;
    const start = random();
    const dueAt = (index: number) =>
      (start + index + looseness * (random() - 0.5)) * spacing;
    return {
      queue,
      played: 0,
      song: queue[0],
      artist: queue[0] && artists.get(queue[0]),
      minGap: Math.ceil((total * MIN_GAP.top) / (count * MIN_GAP.bottom)),
      lastPlace: Number.NEGATIVE_INFINITY,
      dueAt,
      due: dueAt(0),
    };
  });
  type State = (typeof states)[number];

  const order: Song[] = [];
  let shortfall = 0;
  let lastArtist: string | undefined;
  for (let place = 0; place < total; place++) {
    const isOverHalf = (count: number) => count * 2 > total - place;
    const addsRepeat = avoidRepeats
      ? findRepeats(artistLeft, total - place, lastArtist)
      : () => false;
    let next: State | undefined;
    let nextShortBy = 0;
    let nextRepeats = 0;
    for (const state of states) {
      if (!state.song || state.lastPlace === place - 1) continue;
      const shortBy = Math.max(0, state.minGap - (place - state.lastPlace));
      const repeats = Number(addsRepeat(state.artist));
      // Any later and it would have to sit next to itself.
      const isUrgent = isOverHalf(state.queue.length - state.played);
      const difference =
        shortBy - nextShortBy ||
        repeats - nextRepeats ||
        state.due - (next?.due ?? 0);
      if (!next || isUrgent || difference < 0) {
        next = state;
        nextShortBy = shortBy;
        nextRepeats = repeats;
      }
      if (isUrgent) break;
    }
    if (!next?.song) break; // Unreachable while no album is over half the list.
    shortfall += nextShortBy;
    order.push(next.song);
    artistLeft.set(next.artist, (artistLeft.get(next.artist) ?? 0) - 1);
    lastArtist = next.artist;
    next.lastPlace = place;
    next.played++;
    next.due = next.dueAt(next.played);
    next.song = next.queue[next.played];
    next.artist = next.song && artists.get(next.song);
  }
  return { order, shortfall, repeats: countRepeats(order, artists) };
}

/** Orders one album's songs, keeping neighbouring tracks apart. */
function orderTracks(
  songs: readonly Song[],
  artists: Artists,
  random: RandomSource,
): Song[] {
  const neighbours = findNeighbours(songs);
  const fewestRepeats = findFewestRepeats(songs, artists);
  let best: Song[] = [];
  let fewestClashes = Number.POSITIVE_INFINITY;
  let repeats = Number.POSITIVE_INFINITY;
  // How many of the album's songs apart neighbours should be.
  let distance = Math.min(4, Math.max(2, Math.floor(songs.length / 4)));
  for (; distance >= 2 && fewestClashes > 0; distance--) {
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const { order, clashes } = tryTrackOrder(
        songs,
        neighbours,
        artists,
        distance,
        random,
      );
      // Only the shortest distance may settle for clashes.
      if (clashes > 0 && distance > 2) continue;
      const found = countRepeats(order, artists);
      if (
        clashes < fewestClashes ||
        (clashes === fewestClashes && found < repeats)
      ) {
        best = order;
        fewestClashes = clashes;
        repeats = found;
      }
      if (fewestClashes === 0 && repeats <= fewestRepeats) return best;
    }
  }
  return best;
}

type Neighbours = ReadonlyMap<Song, readonly Song[]>;

function tryTrackOrder(
  songs: readonly Song[],
  neighbours: Neighbours,
  artists: Artists,
  distance: number,
  random: RandomSource,
): { order: Song[]; clashes: number } {
  const left = new Set(songs);
  const artistLeft = countByArtist(songs, artists);
  let lastArtist: string | undefined;
  const order: Song[] = [];
  let clashes = 0;
  while (left.size > 0) {
    const tooSoon = new Set(
      order.slice(1 - distance).flatMap((song) => neighbours.get(song) ?? []),
    );
    const allowed = [...left].filter((song) => !tooSoon.has(song));
    if (allowed.length === 0) clashes++;
    const options = allowed.length > 0 ? allowed : [...left];
    // Matters when a compilation is most of the list and sits next to itself.
    const addsRepeat = findRepeats(artistLeft, left.size, lastArtist);
    const better = options.filter((song) => !addsRepeat(artists.get(song)));
    const song = pickRandom(better.length > 0 ? better : options, random);
    if (!song) break;
    order.push(song);
    left.delete(song);
    lastArtist = artists.get(song);
    artistLeft.set(lastArtist, (artistLeft.get(lastArtist) ?? 0) - 1);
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
