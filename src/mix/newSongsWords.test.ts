import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import { createRandom } from '../shuffle/random.ts';
import { leaveNothingOut, mixIn, shuffleMix, turnOff } from './mix.ts';
import {
  addedWords,
  choiceWords,
  notFoundWords,
  searchWords,
} from './newSongsWords.ts';

const picked = ['a', 'b', 'c', 'd'].map((id) => makeSong({ id, title: id }));
const own = shuffleMix(picked, createRandom(1), leaveNothingOut, 'spread');
const added = ['x', 'y'].map((id, index) => ({
  song: makeSong({ id, title: id }),
  after: 2 * (index + 1),
}));
const mixed = mixIn(own, added, new Set(['x']));
const looking = { state: 'looking' } as const;
const done = { state: 'done', hasRunOut: false } as const;
const idle = { state: 'idle' } as const;

describe('beside the choice', () => {
  test.each([
    ['Finding new songs…', own, looking],
    ['Finding new songs…', mixed, looking],
    // On or off.
    ['2 added.', mixed, done],
    ['No good matches found, so nothing was added.', own, done],
    [
      'No more good matches, so none were added.',
      own,
      { state: 'done', hasRunOut: true } as const,
    ],
    [
      undefined,
      own,
      { state: 'failed', failure: { kind: 'offline' } } as const,
    ],
    [undefined, own, idle],
    [
      'They need at least two of your own songs.',
      turnOff(own, new Set(['a', 'b', 'c'])),
      idle,
    ],
  ])('%s', (words, mix, search) => {
    expect(searchWords(mix, search)).toBe(words);
  });
});

test('says what ticking and unticking did', () => {
  const none = { mix: own, newSongs: idle };
  const some = { mix: mixed, newSongs: done };
  expect(choiceWords(true, none, { mix: own, newSongs: looking })).toBe(
    'Finding new songs…',
  );
  expect(choiceWords(true, none, some)).toBe(
    '2 new songs added. Your own songs are in the same order.',
  );
  expect(choiceWords(false, some, none)).toBe(
    'New songs taken out. Your own songs are in the same order.',
  );
  expect(choiceWords(false, { mix: own, newSongs: looking }, none)).toBe(
    'Stopped looking for new songs.',
  );
  expect(
    choiceWords(false, { mix: own, newSongs: done }, none),
  ).toBeUndefined();
  expect(addedWords(1)).toMatch(/^1 new song added\./);
});

test('a failure says how long to wait, if Apple did', () => {
  const wait = (retryAfterSeconds?: number) =>
    notFoundWords({
      kind: 'rate-limited',
      ...(retryAfterSeconds && { retryAfterSeconds }),
    }).body;
  expect(wait()).toContain('Wait a minute, then');
  expect(wait(30)).toContain('Wait about 30 seconds, then');
});
