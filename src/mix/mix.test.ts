import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createRandom } from '../shuffle/random.ts';
import {
  crowdedAlbum,
  describeMix,
  describeRepeat,
  type Mix,
  mixHues,
  shuffleMix,
} from './mix.ts';

const on = (album: string, id: string): Song =>
  makeSong({ id, title: id, albumId: album, albumTitle: album });
const loose = (id: string) => makeSong({ id, title: id });

/** Songs in this order, grouped by their album ID. */
function mixOf(...songs: Song[]): Mix {
  const groups = Map.groupBy(songs, ({ id, albumId }) => albumId ?? id);
  return { songs, albums: [...groups.values()], duplicates: [], from: [] };
}

describe('the sentence under the heading', () => {
  test.each<[string, Mix]>([
    [
      '3 songs from one album, mixed.',
      mixOf(on('a', '1'), on('a', '2'), on('a', '3')),
    ],
    ['1 song.', mixOf(on('a', '1'))],
    ['3 songs, mixed.', mixOf(on('a', '1'), on('b', '2'), loose('3'))],
    [
      '4 songs. Songs from the same album are always at least 3 apart.',
      mixOf(on('a', '1'), loose('2'), loose('3'), on('a', '4')),
    ],
    [
      '3 songs. Songs from the same album are never next to each other.',
      mixOf(on('a', '1'), loose('2'), on('a', '3')),
    ],
    ['3 songs, mixed.', mixOf(on('a', '1'), on('a', '2'), loose('3'))],
  ])('%s', (sentence, mix) => {
    expect(describeMix(mix)).toBe(sentence);
  });

  test('uses the smallest gap of any album', () => {
    const mix = mixOf(
      on('a', '1'),
      on('b', '2'),
      loose('3'),
      on('b', '4'),
      on('a', '5'),
    );
    expect(describeMix(mix)).toContain('never next to each other');
  });
});

describe('an album too big to spread out', () => {
  test('is named when its songs had to go together', () => {
    const mix = mixOf(on('a', '1'), on('a', '2'), on('a', '3'), loose('4'));
    expect(crowdedAlbum(mix)).toBe('a');
  });

  test('is not mentioned when they are apart, or there is only one album', () => {
    expect(
      crowdedAlbum(mixOf(on('a', '1'), loose('2'), on('a', '3'))),
    ).toBeUndefined();
    expect(crowdedAlbum(mixOf(on('a', '1'), on('a', '2')))).toBeUndefined();
  });
});

describe('a repeat left out', () => {
  const [first, second] = [on('Hits', '1'), on('Best of', '2')];
  test('names both albums', () => {
    expect(describeRepeat({ song: second, duplicateOf: first })).toBe(
      '“2” is on both Hits and Best of. You’ll hear it once.',
    );
  });
  test.each([
    ['one album is unknown', { ...second, albumTitle: undefined }],
    ['both have one name', { ...second, albumTitle: 'Hits' }],
  ])('says twice when %s', (_, song) => {
    const { albumTitle, ...rest } = song;
    const repeat = albumTitle ? { ...rest, albumTitle } : rest;
    expect(describeRepeat({ song: repeat, duplicateOf: first })).toBe(
      '“2” was in your picks twice. You’ll hear it once.',
    );
  });
});

describe('shuffling', () => {
  test('gives a new order every time, even for two songs', () => {
    const picked = [on('a', '1'), on('a', '2')];
    const random = createRandom(1);
    let mix = shuffleMix(picked, random);
    for (let time = 0; time < 20; time++) {
      const next = shuffleMix(picked, random, mix);
      expect(next.songs).not.toEqual(mix.songs);
      mix = next;
    }
  });

  test.each<[string, Song[]]>([
    ['two songs', [loose('1'), loose('2')]],
    ['three from one album', [on('a', '1'), on('a', '2'), on('a', '3')]],
    ['an album with one other song', [on('a', '1'), loose('2'), on('a', '3')]],
    ['a repeat', [loose('1'), loose('2'), { ...loose('3'), title: '1' }]],
  ])('never leaves songs in the order they came in: %s', (_, picked) => {
    const random = createRandom(1);
    for (let time = 0; time < 50; time++) {
      const { songs } = shuffleMix(picked, random);
      expect(songs).not.toEqual(picked.filter((song) => songs.includes(song)));
    }
  });

  test('avoids both that order and the last one, if it can', () => {
    const picked = [loose('1'), loose('2'), loose('3')];
    const random = createRandom(1);
    let mix = shuffleMix(picked, random);
    for (let time = 0; time < 50; time++) {
      const next = shuffleMix(picked, random, mix);
      expect(next.songs).not.toEqual(mix.songs);
      expect(next.songs).not.toEqual(picked);
      mix = next;
    }
  });

  test('ends when there is only one order', () => {
    const one = shuffleMix([loose('1')], Math.random);
    expect(shuffleMix([loose('1')], Math.random, one).songs).toHaveLength(1);
  });

  test('colours each song as its album is among her picks', () => {
    const picked = [on('a', '1'), on('b', '2'), on('a', '3'), loose('4')];
    const mix = shuffleMix(picked, createRandom(1));
    const hues = mixHues(mix);
    expect(['1', '2', '3', '4'].map((id) => hues.get(id))).toEqual([
      200,
      337.5,
      200,
      undefined,
    ]);
  });
});
