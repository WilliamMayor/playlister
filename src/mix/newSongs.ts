import type { Song } from '../music/types.ts';
import { removeDuplicates, simplify } from '../shuffle/duplicates.ts';
import { type RandomSource, shuffled } from '../shuffle/random.ts';
import { joinAlbums } from '../shuffle/shuffle.ts';
import { findCoverLabel, findLiveLabel } from './labels.ts';
import type { Added, LeaveOut, Mix } from './mix.ts';

/** Songs she didn't pick, found for her mix. Kept even while she wants none. */
export interface NewSongs {
  /** Those in the mix. */
  added: readonly Added[];
  /** The IDs of those she has turned off. */
  off: readonly string[];
  /** Other good matches, best first. Some may be ones she has left out. */
  spares: readonly Song[];
  /** Artists of songs that she turned off and then shuffled away. */
  unwanted: readonly string[];
  /** The picks they were found for. Missing if there has been no search. */
  from: readonly string[] | undefined;
  /** Whether to look again, even for the same picks. */
  needsMore: boolean;
}

export const noNewSongs: NewSongs = {
  added: [],
  off: [],
  spares: [],
  unwanted: [],
  from: undefined,
  needsMore: false,
};

/** At least this many of hers go before each new song. */
const HERS_BEFORE_EACH = 2;
/** How far a gap's ends can move, for each song in it beyond those. */
const DRIFT = 0.25;
const MAX_TRIES = 20;

/** How many new songs there is room for, among her songs that are on. */
export const roomFor = (hersOn: number) =>
  Math.floor(hersOn / HERS_BEFORE_EACH);

/** Extra to ask for, to replace songs she turns off or leaves out. */
const SPARES = 20;

/** How many new songs to look for, when she has picked this many. */
export const countToFind = (picked: number, { unwanted }: NewSongs) =>
  roomFor(picked) + SPARES + unwanted.length;

/**
 * Takes in what a search found, and puts as many in the mix as there is room
 * for. Those already there stay, though they can move among hers. With nothing
 * found, uses the spares. `own` is her mix without any, and `picked` all her
 * picks.
 */
export function addFound(
  before: NewSongs,
  own: Mix,
  picked: readonly Song[],
  found: readonly Song[],
  random: RandomSource,
): NewSongs {
  const pool = [
    ...before.added.map(({ song }) => song),
    ...before.spares,
    ...found,
  ];
  const chosen = findUsable(pool, picked, own.leaveOut, before.unwanted).slice(
    0,
    roomFor(own.on.length),
  );
  const added =
    chosen.length > before.added.length
      ? place(own, chosen, random)
      : before.added;
  return { ...before, added, spares: findSpares(pool, added, before.unwanted) };
}

/**
 * For a new order of hers. Keeps those that are on, and replaces the others with
 * spares. If there aren't enough, she gets another search.
 *
 * If her picks have changed, the old songs may not suit the new ones. So they
 * keep only the share of the room that matches how many of her songs they were
 * found for, and the rest waits for a search. Adding music alone never takes any out.
 */
export function renew(
  before: NewSongs,
  own: Mix,
  picked: readonly Song[],
  random: RandomSource,
): NewSongs {
  const ids = new Set(own.from);
  const foundFor = new Set(before.from ?? own.from);
  const kept = [...foundFor].filter((id) => ids.has(id)).length;
  if (kept === 0) return noNewSongs;
  const hasChanged = kept < ids.size || kept < foundFor.size;
  const off = new Set(before.off);
  const turnedOff = before.added.filter(({ song }) => off.has(song.id));
  const unwanted = [
    ...before.unwanted,
    ...turnedOff.map(({ song }) => simplify(song.artist)),
  ];
  const pool = [
    ...before.added.map(({ song }) => song),
    ...(hasChanged ? [] : before.spares),
  ];
  const keptOn = own.on.filter(({ id }) => foundFor.has(id)).length;
  const share = keptOn / Math.max(own.on.length, 1);
  const room = Math.ceil(roomFor(own.on.length) * share);
  const chosen = findUsable(pool, picked, own.leaveOut, unwanted);
  const added = place(own, chosen.slice(0, room), random);
  const lacksSome =
    turnedOff.length > 0 && added.length < Math.min(room, before.added.length);
  return {
    added,
    off: [],
    spares: hasChanged ? [] : findSpares(pool, added, unwanted),
    unwanted,
    from: before.from,
    needsMore: before.needsMore || hasChanged || lacksSome,
  };
}

/**
 * For another choice of what to leave out that hasn't changed the order of hers.
 * Spares take the places of new songs that she now leaves out. Any of those that
 * were off don't come back.
 */
export function relabel(
  before: NewSongs,
  picked: readonly Song[],
  leaveOut: LeaveOut,
): NewSongs {
  const pool = [...before.added.map(({ song }) => song), ...before.spares];
  const usable = findUsable(pool, picked, leaveOut, before.unwanted);
  const canStay = new Set(usable);
  if (before.added.every(({ song }) => canStay.has(song))) return before;
  for (const { song } of before.added) canStay.delete(song);
  const others = canStay.values();
  const stays = new Set(usable);
  const added = before.added.flatMap(({ song, after }) => {
    const next = stays.has(song) ? song : others.next().value;
    return next ? { song: next, after } : [];
  });
  const off = new Set(before.off);
  const turnedDown = before.added.filter(
    ({ song }) => off.has(song.id) && !stays.has(song),
  );
  const unwanted = [
    ...before.unwanted,
    ...turnedDown.map(({ song }) => simplify(song.artist)),
  ];
  return {
    ...before,
    added,
    off: before.off.filter((id) => added.some(({ song }) => song.id === id)),
    spares: findSpares(pool, added, unwanted),
    unwanted,
  };
}

/** One for each artist, and nothing she has, or has turned down. */
function findUsable(
  songs: readonly Song[],
  picked: readonly Song[],
  leaveOut: LeaveOut,
  unwanted: readonly string[],
): Song[] {
  const taken = new Set([
    ...unwanted,
    ...picked.map(({ artist }) => simplify(artist)),
  ]);
  const wanted = songs.filter((song) => {
    const artist = simplify(song.artist);
    if (song.unavailable || taken.has(artist)) return false;
    if (leaveOut.live && findLiveLabel(song)) return false;
    if (leaveOut.covers && findCoverLabel(song)) return false;
    taken.add(artist);
    return true;
  });
  const distinct = new Set(removeDuplicates([...picked, ...wanted]).songs);
  return wanted.filter((song) => distinct.has(song));
}

/** One for each artist too, so that searching again doesn't pile them up. */
function findSpares(
  pool: readonly Song[],
  added: readonly Added[],
  unwanted: readonly string[],
): Song[] {
  const taken = new Set([
    ...unwanted,
    ...added.map(({ song }) => simplify(song.artist)),
  ]);
  return pool.filter((song) => {
    const artist = simplify(song.artist);
    if (taken.has(artist)) return false;
    taken.add(artist);
    return true;
  });
}

/**
 * Spreads new songs through hers. Each has the least it may have before it, and
 * the rest of hers are shared out evenly, give or take a little.
 */
function place(
  own: Mix,
  songs: readonly Song[],
  random: RandomSource,
): Added[] {
  if (songs.length === 0) return [];
  // Where her songs that are on are in the list.
  const on = own.songs.flatMap(({ id }, index) =>
    own.off.has(id) ? [] : index,
  );
  const spareRoom = on.length - HERS_BEFORE_EACH * songs.length;
  const share = spareRoom / (songs.length + 1);
  const slots = songs.map((_, index) => {
    const drift = (random() * 2 - 1) * DRIFT;
    const before =
      HERS_BEFORE_EACH * (index + 1) + Math.round(share * (index + 1 + drift));
    const [previous, next] = [on[before - 1] ?? 0, on[before]];
    return {
      after: previous + 1,
      neighbours: [previous, next].map((at) => own.songs[at ?? -1]?.id),
    };
  });

  const albumOf = new Map(
    joinAlbums(own.albums, songs).flatMap((group, index) =>
      group.map(({ id }) => [id, index]),
    ),
  );
  let best: { added: Added[]; clashes: number } | undefined;
  for (let tries = 0; tries < MAX_TRIES && best?.clashes !== 0; tries++) {
    const left = shuffled(songs, random);
    let clashes = 0;
    const added = slots.map(({ after, neighbours }) => {
      const beside = neighbours.map((id) => albumOf.get(id ?? ''));
      const at = left.findIndex(({ id }) => !beside.includes(albumOf.get(id)));
      if (at < 0) clashes++;
      const [song] = left.splice(Math.max(at, 0), 1);
      return { song: song as Song, after };
    });
    if (!best || clashes < best.clashes) best = { added, clashes };
  }
  return best?.added ?? [];
}
