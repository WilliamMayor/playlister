import type { Song } from '../music/types.ts';
import { colourAlbums } from '../picks/colours.ts';
import type { Duplicate } from '../shuffle/duplicates.ts';
import type { RandomSource } from '../shuffle/random.ts';
import { shuffleSongs } from '../shuffle/shuffle.ts';
import { count } from '../ui/words.ts';

/** An order for her picks. It never changes: shuffling again makes another. */
export interface Mix {
  /** In the order shown, which is the order saved. */
  songs: readonly Song[];
  /** The same songs, as the albums the shuffle kept apart. */
  albums: readonly (readonly Song[])[];
  duplicates: readonly Duplicate[];
  /** The IDs of every pick it was made from, repeats included. */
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
  previous?: Mix,
): Mix {
  let result = shuffleSongs(picked, random);
  for (let tries = 1; tries < MAX_TRIES; tries++) {
    const isRepeat = isSameOrder(result.songs, previous?.songs);
    if (!isRepeat && !isAsPicked(result.songs)) break;
    const next = shuffleSongs(picked, random);
    if (isRepeat || !isSameOrder(next.songs, previous?.songs)) result = next;
  }
  return {
    songs: result.songs,
    albums: result.albums.map(({ songs }) => songs),
    duplicates: result.duplicates,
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
 * The album with so many of the songs that some had to go side by side. The
 * shuffle only does that to one with more than half of them.
 */
export function crowdedAlbum(mix: Mix): string | undefined {
  if (mix.albums.length < 2 || smallestGap(mix) > 1) return undefined;
  const largest = mix.albums.reduce((a, b) => (b.length > a.length ? b : a));
  return (
    largest.find(({ albumTitle }) => albumTitle)?.albumTitle ?? 'one album'
  );
}

export function describeRepeat({ song, duplicateOf }: Duplicate): string {
  const [kept, left] = [duplicateOf.albumTitle, song.albumTitle];
  const where =
    kept && left && kept !== left
      ? `is on both ${kept} and ${left}`
      : 'was in your picks twice';
  return `“${song.title}” ${where}. You’ll hear it once.`;
}
