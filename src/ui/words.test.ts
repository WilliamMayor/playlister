import { expect, test } from 'vitest';
import { count, waitInWords } from './words.ts';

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
