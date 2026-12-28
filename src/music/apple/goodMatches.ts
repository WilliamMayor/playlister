import { type RandomSource, shuffled } from '../../shuffle/random.ts';

/*
 * What makes a new artist a good match for her music. Apple gives no score, only
 * a list of up to 20 similar artists for each artist, seemingly closest first.
 *
 * The rule: the new artist and one of hers must be on each other's lists. If no
 * other artist of hers is linked to the new one, in either direction, both must
 * also be in the top 10.
 *
 * Why, from trying it on Apple's real catalogue in December 2026:
 * - Apple lists the biggest stars as similar to almost anyone, but not the other
 *   way round. Billie Eilish was listed for 5 artists in a folk mix, and listed
 *   none of them. Asking for both directions removes most of these, and oddities
 *   such as Jay Chou for Elbow.
 * - Being like several of her artists is a strong sign by itself. With only one
 *   to go on, matches past about 10th place were often of the same era or fame
 *   and little else.
 */
const LIST_LENGTH = 20;
const CLOSE_PLACES = 10;

export interface Artist {
  id: string;
  name: string;
}

/** One of her artists. */
export interface Source {
  id: string;
  /** How many of her songs are by them. */
  songCount: number;
}

/** For each artist ID, the artists Apple lists as similar, closest first. */
export type SimilarArtists = ReadonlyMap<string, readonly Artist[]>;

export interface Match {
  artist: Artist;
  /** Higher is better. Means nothing except next to another. */
  score: number;
  /** Which of her artists it is most like. */
  closest: Source;
  isGood: boolean;
}

/** Her most frequent artists count for more, but shouldn't drown out the rest. */
const weightOf = ({ songCount }: Source) => Math.sqrt(songCount);

/**
 * Rates an artist against hers. `isGood` needs the artist's own similar artists.
 * Undefined if nothing links them.
 */
export function rate(
  artist: Artist,
  sources: readonly Source[],
  similar: SimilarArtists,
): Match | undefined {
  /** From 0 for the closest, or undefined if it isn't listed. */
  const placeIn = (listOwner: string, id: string) => {
    const place = similar.get(listOwner)?.findIndex((item) => item.id === id);
    return place === -1 ? undefined : place;
  };
  let score = 0;
  let linkCount = 0;
  let isMutual = false;
  let isClose = false;
  let closest: { source: Source; strength: number } | undefined;
  for (const source of sources) {
    const theirs = placeIn(source.id, artist.id);
    const back = placeIn(artist.id, source.id);
    const places = [theirs, back].filter((place) => place !== undefined);
    if (places.length === 0) continue;
    linkCount++;
    if (places.length === 2) {
      isMutual = true;
      isClose ||= places.every((place) => place < CLOSE_PLACES);
    }
    const strength =
      weightOf(source) *
      places.reduce((sum, place) => sum + 1 - place / LIST_LENGTH, 0);
    score += strength;
    if (!closest || strength > closest.strength) closest = { source, strength };
  }
  if (!closest) return undefined;
  return {
    artist,
    score,
    closest: closest.source,
    isGood: isMutual && (linkCount > 1 || isClose),
  };
}

export const byScore = (a: Match, b: Match) => b.score - a.score;

/** In random order, but better matches tend to come first. */
export function shuffledByScore(
  matches: readonly Match[],
  random: RandomSource,
): Match[] {
  return matches
    .map((match) => ({ match, key: random() ** (1 / match.score) }))
    .sort((a, b) => b.key - a.key)
    .map(({ match }) => match);
}

/**
 * Takes up to `max`, drawn from across her artists: more for those with more of
 * her songs, but never mostly from one if there are others. Within each, takes
 * them in the order given.
 */
export function takeFromAcross(
  matches: readonly Match[],
  max: number,
  random: RandomSource,
): Match[] {
  // Map.groupBy would do this, but needs Safari 17.4.
  const groups = new Map<Source, Match[]>();
  for (const match of matches) {
    const group = groups.get(match.closest);
    if (group) group.push(match);
    else groups.set(match.closest, [match]);
  }
  // The random start decides who goes without if there isn't room for everyone.
  const queues = shuffled([...groups], random).map(([source, queue]) => {
    const step = 1 / weightOf(source);
    return { queue, step, turn: random() * step };
  });
  const taken: Match[] = [];
  while (taken.length < max) {
    const waiting = queues.filter(({ queue }) => queue.length > 0);
    const [first, ...others] = waiting;
    if (!first) break;
    const next = others.reduce((a, b) => (b.turn < a.turn ? b : a), first);
    next.turn += next.step;
    taken.push(...next.queue.splice(0, 1));
  }
  return taken;
}
