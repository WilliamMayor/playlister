import { removeDuplicates, simplify } from '../../shuffle/duplicates.ts';
import { type RandomSource, shuffled } from '../../shuffle/random.ts';
import { MusicServiceError } from '../errors.ts';
import type { RequestOptions } from '../service.ts';
import type { Song } from '../types.ts';
import { type Resource, toArtist, toSong } from './convert.ts';
import {
  type Artist,
  byScore,
  type Match,
  rate,
  type SimilarArtists,
  type Source,
  shuffledByScore,
  takeFromAcross,
} from './goodMatches.ts';
import { CATALOG, type createSession, type Params } from './session.ts';

/*
 * At most 10 requests, however long her list: 1 for her songs' artists, 2 for
 * artists similar to those, 3 to check that the likeness goes both ways, and 4
 * for popular songs.
 *
 * Apple documents no limits for these. 300 songs and 50 artists worked, but
 * asking for the popular songs of 40 artists sometimes failed.
 */
const SONGS_PER_REQUEST = 300;
const SIMILAR_PER_REQUEST = 50;
const POPULAR_PER_REQUEST = 25;
const MOST_SOURCES = 2 * SIMILAR_PER_REQUEST;
const MOST_CANDIDATES = 3 * SIMILAR_PER_REQUEST;
const MOST_NEW_ARTISTS = 4 * POPULAR_PER_REQUEST;

/** Extra artists to look up, as some have no songs that can be used. */
const SPARE_ARTISTS = 10;

/** A song is chosen from this many of an artist's most popular. */
const TOP_SONGS = 5;

/**
 * Apple doesn't document this, but it makes these replies about ten times faster
 * and smaller. Without it, Apple often gives up on larger requests.
 */
const WITHOUT_RELATIONSHIPS = { 'omit[resource]': 'relationships' };

interface Reply {
  data?: Resource[];
}

/** See `getRelatedSongs` in service.ts, and goodMatches.ts for the rule. */
export async function findRelatedSongs(
  session: ReturnType<typeof createSession>,
  songs: readonly Song[],
  max: number,
  random: RandomSource,
  { signal }: RequestOptions = {},
): Promise<Song[]> {
  signal?.throwIfAborted();
  let firstError: unknown;

  /** Leaves out what couldn't be fetched, and remembers why. */
  async function fetchAll(
    kind: 'artists' | 'songs',
    ids: readonly string[],
    perRequest: number,
    params: Params,
  ): Promise<Resource[]> {
    const requests = inGroups(ids, perRequest).map(async (group) => {
      const reply = (await session.request(`${CATALOG}/${kind}`, {
        params: { ids: group.join(','), ...params },
        signal,
      })) as Reply | undefined;
      if (!reply?.data) throw new MusicServiceError({ kind: 'unknown' });
      return reply.data;
    });
    const results = await Promise.allSettled(requests);
    signal?.throwIfAborted();
    return results.flatMap((result) => {
      if (result.status === 'fulfilled') return result.value;
      firstError ??= result.reason;
      return [];
    });
  }

  async function fetchSimilar(ids: readonly string[]): Promise<SimilarArtists> {
    const artists = await fetchAll('artists', ids, SIMILAR_PER_REQUEST, {
      views: 'similar-artists',
      'limit[artists:similar-artists]': 20,
      'fields[artists]': 'name',
      ...WITHOUT_RELATIONSHIPS,
    });
    return new Map(
      artists.map((artist) => [
        artist.id,
        (artist.views?.['similar-artists']?.data ?? []).map(toArtist),
      ]),
    );
  }

  async function fetchPopular(ids: readonly string[]) {
    const artists = await fetchAll('artists', ids, POPULAR_PER_REQUEST, {
      views: 'top-songs',
      ...WITHOUT_RELATIONSHIPS,
    });
    return new Map(
      artists.map((artist) => [
        artist.id,
        (artist.views?.['top-songs']?.data ?? []).map(toSong),
      ]),
    );
  }

  async function find(): Promise<Song[]> {
    if (max <= 0) return [];
    const credited = await fetchAll(
      'songs',
      sampleCatalogIds(songs, random),
      SONGS_PER_REQUEST,
      {
        include: 'artists',
        'fields[songs]': 'artistName',
        'fields[artists]': 'name',
      },
    );
    const credits = credited.map(
      (song) => song.relationships?.artists?.data?.map(toArtist) ?? [],
    );
    const sources = findSources(credits, random);
    const similar = await fetchSimilar(sources.map(({ id }) => id));

    const isHers = matcher([
      ...songs.map(({ artist }) => artist),
      ...credits.flat().map(({ name }) => name),
    ]);
    const candidates = new Map<string, Artist>();
    for (const artist of [...similar.values()].flat()) {
      if (simplify(artist.name) && !isHers(artist.name)) {
        candidates.set(artist.id, artist);
      }
    }
    const rateAll = (artists: Iterable<Artist>, lists: SimilarArtists) =>
      [...artists]
        .map((artist) => rate(artist, sources, lists))
        .filter((match) => match !== undefined);
    const shortlist = takeFromAcross(
      rateAll(candidates.values(), similar).sort(byScore),
      MOST_CANDIDATES,
      random,
    ).map(({ artist }) => artist);

    const theirs = await fetchSimilar(shortlist.map(({ id }) => id));
    const matches = rateAll(shortlist, new Map([...similar, ...theirs]));
    const chosen = takeFromAcross(
      shuffledByScore(
        withoutRepeats(matches.filter(({ isGood }) => isGood).sort(byScore)),
        random,
      ),
      Math.min(max + SPARE_ARTISTS, MOST_NEW_ARTISTS),
      random,
    );

    const popular = await fetchPopular(chosen.map(({ artist }) => artist.id));
    const found: { match: Match; song: Song }[] = [];
    for (const match of chosen) {
      if (found.length >= max) break;
      const { id, name } = match.artist;
      const usable = (popular.get(id) ?? []).filter(
        (song) => isTheirsAlone(song, name) && !song.unavailable,
      );
      // Comparing with all her songs is slow, so do it last.
      const song = shuffled(usable.slice(0, TOP_SONGS), random).find(
        (choice) => !isCopy(choice, songs),
      );
      if (song) found.push({ match, song });
    }
    return found
      .sort((a, b) => byScore(a.match, b.match))
      .map(({ song }) => song);
  }

  const found = await find();
  // Finding nothing is only an answer if Apple answered everything.
  if (found.length === 0 && firstError) throw firstError;
  return found;
}

function inGroups<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

/**
 * The IDs of as many songs as fit in one request. If that isn't all of them,
 * takes one by each artist, then a second by each, and so on.
 */
function sampleCatalogIds(
  songs: readonly Song[],
  random: RandomSource,
): string[] {
  const seen = new Map<string, number>();
  return (
    shuffled(songs, random)
      // Library IDs start with a letter, and the catalogue doesn't know them.
      .filter(({ id }) => /^\d+$/.test(id))
      .map(({ id, artist }) => {
        const turn = seen.get(artist) ?? 0;
        seen.set(artist, turn + 1);
        return { id, turn };
      })
      .sort((a, b) => a.turn - b.turn)
      .slice(0, SONGS_PER_REQUEST)
      .map(({ id }) => id)
  );
}

/**
 * Each song's main artist, which Apple credits first. Guests are left out, as a
 * rapper on one folk song says little about her taste.
 */
function findSources(
  credits: readonly Artist[][],
  random: RandomSource,
): Source[] {
  const counts = new Map<string, number>();
  for (const [main] of credits) {
    if (main) counts.set(main.id, (counts.get(main.id) ?? 0) + 1);
  }
  return shuffled([...counts], random)
    .map(([id, songCount]) => ({ id, songCount }))
    .sort((a, b) => b.songCount - a.songCount)
    .slice(0, MOST_SOURCES);
}

/**
 * Tells whether a name is one of these, or part of one, or has one as part of
 * it: "Nick Cave" and "Nick Cave & The Bad Seeds" count as the same. Now and
 * then that leaves out someone else, which does no harm.
 */
function matcher(names: readonly string[]): (name: string) => boolean {
  const padded = (name: string) => ` ${simplify(name)} `;
  const known = [...new Set(names.map(padded))].filter((name) => name.trim());
  return (name) => {
    const wanted = padded(name);
    return known.some((one) => one.includes(wanted) || wanted.includes(one));
  };
}

function withoutRepeats(matches: readonly Match[]): Match[] {
  const kept: Match[] = [];
  for (const match of matches) {
    const isRepeat = matcher(kept.map(({ artist }) => artist.name));
    if (!isRepeat(match.artist.name)) kept.push(match);
  }
  return kept;
}

/** Guests are named in the artist, or in the title as "(feat. …)". */
function isTheirsAlone({ title, artist }: Song, name: string): boolean {
  return (
    simplify(artist) === simplify(name) &&
    !/[([](feat|ft|featuring|with)\b/i.test(title)
  );
}

function isCopy(song: Song, songs: readonly Song[]): boolean {
  return !removeDuplicates([...songs, song]).songs.includes(song);
}
