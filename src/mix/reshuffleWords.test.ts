import { describe, expect, test } from 'vitest';
import type { UnavailableSong } from '../music/types.ts';
import { leftOutWords, tooFewWords } from './reshuffleWords.ts';

const playlist = { id: 'road', name: 'Road trip' };
const gone = (count: number): UnavailableSong[] =>
  Array(count).fill({ title: 'Gone' });

describe('why a playlist has too few songs to reshuffle', () => {
  test.each<[number, number, string]>([
    [0, 0, 'It has no songs in it.'],
    [1, 0, 'It has only one song, and a mix needs at least two.'],
    [1, 3, 'Only one of its songs can be used, and a mix needs at least two.'],
    [
      2,
      0,
      'Without repeats it has only one song, and a mix needs at least two.',
    ],
    [
      2,
      1,
      'Without repeats and songs that can’t be used, it has only one song, and a mix needs at least two.',
    ],
    [
      0,
      1,
      'Its only song can’t be used. It may be a video, or a song that isn’t on Apple Music.',
    ],
    [
      0,
      2,
      'None of its songs can be used. They may be videos, or songs that aren’t on Apple Music.',
    ],
  ])('%i usable and %i not: %s', (usable, unavailable, reason) => {
    expect(tooFewWords({ usable, unavailable: gone(unavailable) })).toBe(
      `${reason} Your picks haven’t changed.`,
    );
  });
});

describe('what a reshuffle left out', () => {
  const words = (unavailable: number, repeats: number) =>
    leftOutWords({ playlist, repeats, unavailable: gone(unavailable) });

  test('nothing', () => {
    expect(words(0, 0)).toBeUndefined();
  });

  test.each<[number, number, string, string]>([
    [
      1,
      0,
      '1 song can’t be used',
      'It may be a video, or a song that isn’t on Apple Music.',
    ],
    [
      3,
      1,
      '3 songs can’t be used',
      'They may be videos, or songs that aren’t on Apple Music. 1 repeat was also left out.',
    ],
    [
      3,
      2,
      '3 songs can’t be used',
      'They may be videos, or songs that aren’t on Apple Music. 2 repeats were also left out.',
    ],
    [
      0,
      1,
      '1 repeat was left out',
      '“Road trip” has the same song more than once.',
    ],
    [
      0,
      2,
      '2 repeats were left out',
      '“Road trip” has some songs more than once.',
    ],
  ])(
    '%i that can’t be used and %i repeats',
    (unavailable, repeats, title, body) => {
      expect(words(unavailable, repeats)).toEqual({ title, body });
    },
  );
});
