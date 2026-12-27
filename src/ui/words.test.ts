import { expect, test } from 'vitest';
import { count, unplayableWords, waitInWords } from './words.ts';

test('counts', () => {
  expect(count(1, 'song')).toBe('1 song');
  expect(count(0, 'song')).toBe('0 songs');
  expect(count(1234, 'song')).toBe('1,234 songs');
});

test.each([
  [1, '5 seconds'],
  [30, '30 seconds'],
  [36, '40 seconds'],
  [58, '1 minute'],
  [90, '2 minutes'],
  [300, '5 minutes'],
])('%i seconds is about %s', (seconds, words) => {
  expect(waitInWords(seconds)).toBe(words);
});

test.each([
  [['Anchor'], '“Anchor” can’t be played.'],
  [[''], '“Untitled song” can’t be played.'],
  [['Anchor', 'Gulls'], '2 songs can’t be played: “Anchor” and “Gulls”.'],
  [['A', 'B', 'C'], '3 songs can’t be played: “A”, “B” and “C”.'],
])('names every song that can’t be played: %j', (titles, words) => {
  expect(unplayableWords(titles)).toBe(words);
});
