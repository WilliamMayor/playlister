import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createRandom } from '../shuffle/random.ts';
import type { ShuffleMethod } from '../shuffle/shuffle.ts';
import {
  type LeaveOut,
  leaveNothingOut,
  type Mix,
  mixIn,
  shuffleMix,
  turnOff,
} from './mix.ts';
import {
  addFound,
  type NewSongs,
  noNewSongs,
  relabel,
  renew,
} from './newSongs.ts';

const hers = (count: number, albums = 12): Song[] =>
  Array.from({ length: count }, (_, index) =>
    makeSong({
      id: `h${index}`,
      title: `Hers ${index}`,
      artist: `Artist ${index % albums}`,
      albumId: `a${index % albums}`,
      albumTitle: `Album ${index % albums}`,
    }),
  );
const news = (count: number, from = 0): Song[] =>
  Array.from({ length: count }, (_, index) =>
    makeSong({
      id: `n${from + index}`,
      title: `New ${from + index}`,
      artist: `New Artist ${from + index}`,
      albumId: `na${from + index}`,
      albumTitle: `New Album ${from + index}`,
    }),
  );
const shuffle = (
  songs: readonly Song[],
  { method = 'spread' as ShuffleMethod, leaveOut = leaveNothingOut } = {},
) => shuffleMix(songs, createRandom(3), leaveOut, method);
const find = (own: Mix, picked: readonly Song[], found: readonly Song[]) =>
  addFound(noNewSongs, own, picked, found, createRandom(5));
const show = (own: Mix, { added, off }: NewSongs) =>
  mixIn(own, added, new Set(off));
const added = ({ added }: NewSongs) => added.map(({ song }) => song.id);
const places = (mix: Mix) =>
  mix.songs.flatMap(({ id }, index) => (mix.newIds.has(id) ? [index] : []));

/** How many of her songs that are on come before each new one, since the last. */
function gapsBefore(mix: Mix): number[] {
  const gaps: number[] = [];
  let gap = 0;
  for (const { id } of mix.songs) {
    if (mix.newIds.has(id)) {
      gaps.push(gap);
      gap = 0;
    } else if (!mix.off.has(id)) gap++;
  }
  return gaps;
}

describe('placing new songs', () => {
  test.each<[number, number, ShuffleMethod]>([
    [209, 104, 'spread'],
    [209, 100, 'random'],
    [209, 20, 'spread'],
    [209, 1, 'spread'],
    [30, 9, 'random'],
    [5, 2, 'spread'],
    [2, 1, 'spread'],
  ])(
    'among %i of hers, all %i go in with at least 2 of hers before each (%s)',
    (total, count, method) => {
      const picked = hers(total);
      const own = shuffle(picked, { method });
      for (let seed = 0; seed < 20; seed++) {
        const found = addFound(
          noNewSongs,
          own,
          picked,
          news(count),
          createRandom(seed),
        );
        const mix = show(own, found);
        expect(gapsBefore(mix)).toHaveLength(count);
        expect(Math.min(...gapsBefore(mix))).toBeGreaterThanOrEqual(2);
        expect(mix.songs.filter(({ id }) => !mix.newIds.has(id))).toEqual(
          own.songs,
        );
      }
    },
  );

  test('never more than one for every 2 of hers, and the rest are kept spare', () => {
    const picked = hers(9);
    const found = find(shuffle(picked), picked, news(10));
    expect(added(found)).toHaveLength(4);
    expect(added(found).sort()).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(found.spares.map(({ id }) => id)).toEqual([
      'n4',
      'n5',
      'n6',
      'n7',
      'n8',
      'n9',
    ]);
  });

  test('a few are spread through the whole mix, with gaps that vary a little', () => {
    const picked = hers(209);
    const own = shuffle(picked);
    const gaps = gapsBefore(show(own, find(own, picked, news(20))));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(15);
    expect(new Set(gaps).size).toBeGreaterThan(2);
  });

  test('a single one goes near the middle', () => {
    const picked = hers(40);
    const own = shuffle(picked);
    const [place = 0] = places(show(own, find(own, picked, news(1))));
    expect(place).toBeGreaterThan(10);
    expect(place).toBeLessThan(30);
  });

  test('counts only her songs that are on', () => {
    const picked = hers(12);
    const all = shuffle(picked);
    const off = new Set(all.songs.slice(2, 8).map(({ id }) => id));
    const own = turnOff(all, off);
    const mix = show(own, find(own, picked, news(9)));
    expect(mix.newIds.size).toBe(3);
    expect(Math.min(...gapsBefore(mix))).toBeGreaterThanOrEqual(2);
  });

  test('puts one that shares an album with hers away from it', () => {
    const picked = hers(24);
    const own = shuffle(picked);
    const compilation = news(3).map((song) => ({ ...song, albumId: 'a1' }));
    for (let seed = 0; seed < 30; seed++) {
      const found = addFound(
        noNewSongs,
        own,
        picked,
        [...compilation, ...news(5, 3)],
        createRandom(seed),
      );
      const { songs } = show(own, found);
      songs.forEach((song, index) => {
        expect(song.albumId).not.toBe(songs[index + 1]?.albumId);
      });
    }
  });

  test('tries again if the last one left would sit beside its album', () => {
    const picked = hers(4);
    const [fromHers, other] = news(2) as [Song, Song];
    for (let seed = 0; seed < 100; seed++) {
      const random = createRandom(seed);
      const own = shuffleMix(picked, random, leaveNothingOut, 'random');
      const last = own.songs[3] as Song;
      const compilation = {
        ...fromHers,
        albumId: last.albumId,
        albumTitle: last.albumTitle,
      } as Song;
      const found = addFound(
        noNewSongs,
        own,
        picked,
        [compilation, other],
        random,
      );
      // After her second song, and after her fourth.
      expect(added(found)).toEqual([fromHers.id, other.id]);
    }
  });
});

describe('which new songs are used', () => {
  test('none is hers, a copy of hers, by her artists, or by one artist twice', () => {
    const picked = hers(20);
    const [first, second, third, fourth, fifth] = news(5);
    if (!first || !second || !third || !fourth || !fifth) throw new Error();
    picked[0] = { ...(picked[0] as Song), isrc: 'GB1234567890' };
    const own = shuffle(picked);
    const found = find(own, picked, [
      picked[3] as Song,
      { ...first, isrc: 'GB-123-45-67890' },
      { ...second, artist: 'ARTIST 4' },
      third,
      { ...fourth, artist: third.artist },
      { ...fifth, unavailable: true },
    ]);
    expect(added(found)).toEqual(['n2']);
  });

  test('leaves out those labelled live or as covers, if she does', () => {
    const picked = hers(20);
    const [plain, live, cover] = news(3) as [Song, Song, Song];
    const songs = [
      plain,
      { ...live, title: 'New 1 (Live)' },
      { ...cover, title: 'New 2 (Karaoke Version)' },
    ];
    const use = (leaveOut: LeaveOut) =>
      added(find(shuffle(picked, { leaveOut }), picked, songs)).sort();
    expect(use(leaveNothingOut)).toEqual(['n0', 'n1', 'n2']);
    expect(use({ live: true, covers: false })).toEqual(['n0', 'n2']);
    expect(use({ live: false, covers: true })).toEqual(['n0', 'n1']);
  });
});

describe('a new order', () => {
  const picked = hers(8);
  const own = shuffle(picked);
  const next = shuffleMix(
    picked,
    createRandom(8),
    leaveNothingOut,
    'spread',
    own,
  );
  const looked = (count: number): NewSongs => ({
    ...find(own, picked, news(count)),
    from: own.from,
  });

  test('keeps those that are on, and replaces those that are off', () => {
    const before = looked(6);
    const off = added(before).slice(0, 2);
    const after = renew({ ...before, off }, next, picked, createRandom(1));
    expect(added(after)).toHaveLength(4);
    expect(added(after)).toEqual(
      expect.arrayContaining([...added(before).slice(2), 'n4', 'n5']),
    );
    expect(after.off).toEqual([]);
    expect(after.from).toEqual(own.from);
    // Nor are they brought back later, even if they are found again.
    const again = addFound(
      { ...after, off: ['n4'] },
      next,
      picked,
      news(6),
      createRandom(1),
    );
    const last = renew(again, own, picked, createRandom(1));
    for (const id of [...off, 'n4']) expect(added(last)).not.toContain(id);
  });

  test('asks to look again only if some she turned off couldn’t be replaced', () => {
    const few = looked(3);
    expect(renew(few, next, picked, createRandom(1)).from).toEqual(own.from);
    const [gone = ''] = added(few);
    const after = renew({ ...few, off: [gone] }, next, picked, createRandom(1));
    expect(added(after)).toHaveLength(2);
    expect(after.from).toBeUndefined();
  });

  test('of other picks altogether forgets everything', () => {
    const others = hers(8).map((song) => ({ ...song, id: `other ${song.id}` }));
    const other = shuffle(others);
    expect(renew(looked(6), other, others, createRandom(1))).toEqual(
      noNewSongs,
    );
  });

  test('takes out any by an artist she has now picked', () => {
    const before = looked(4);
    const more = [
      ...picked,
      makeSong({ id: 'x', title: 'X', artist: 'New Artist 2' }),
    ];
    const after = renew(before, shuffle(more), more, createRandom(1));
    expect(added(after)).toHaveLength(3);
    expect(added(after)).not.toContain('n2');
  });
});

test('finding more keeps those already there, on or off', () => {
  const picked = hers(20);
  const own = shuffle(picked);
  const before = { ...find(own, picked, news(3)), off: ['n1'] };
  const after = addFound(before, own, picked, news(4, 2), createRandom(1));
  expect(added(after).sort()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
  expect(after.off).toEqual(['n1']);
});

test('finding more changes nothing in the list if there is no more room', () => {
  const picked = hers(8);
  const own = shuffle(picked);
  const before = find(own, picked, news(4));
  const some = turnOff(own, new Set([own.songs[0]?.id ?? '']));
  const after = addFound(before, some, picked, news(4, 4), createRandom(1));
  expect(after.added).toBe(before.added);
  expect(after.spares).toHaveLength(4);
});

test('a choice of what to leave out swaps new songs where they are', () => {
  const picked = hers(8);
  const own = shuffle(picked);
  const songs = news(6);
  songs[1] = { ...(songs[1] as Song), title: 'New 1 (Live)' };
  const before = find(own, picked, songs);
  const live = { live: true, covers: false };
  const after = relabel(before, picked, live);
  const at = added(before).indexOf('n1');
  expect(added(after).toSpliced(at, 1)).toEqual(added(before).toSpliced(at, 1));
  expect(added(after)[at]).toBe('n4');
  expect(after.added.map((song) => song.after)).toEqual(
    before.added.map((song) => song.after),
  );
  expect(after.spares.map(({ id }) => id).sort()).toEqual(['n1', 'n5']);
  expect(relabel(after, picked, live)).toBe(after);
});
