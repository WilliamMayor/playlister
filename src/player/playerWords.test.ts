import { expect, it } from 'vitest';
import { playerWords } from './playerWords.ts';

it('names one skipped song, and counts more', () => {
  expect(playerWords({ kind: 'skipped', titles: ['Low Tide'] })).toEqual({
    body: '“Low Tide” can’t be played, so it was skipped.',
    isInformation: true,
  });
  expect(playerWords({ kind: 'skipped', titles: ['A', 'B', 'C'] }).body).toBe(
    '3 songs can’t be played, so they were skipped.',
  );
});

it('uses the time Apple gives', () => {
  const words = (retryAfterSeconds?: number) =>
    playerWords({
      kind: 'failed',
      failure: {
        kind: 'rate-limited',
        ...(retryAfterSeconds && { retryAfterSeconds }),
      },
    }).body;
  expect(words()).toBe(
    'Your mix is still here. Wait a minute, then try again.',
  );
  expect(words(30)).toBe(
    'Your mix is still here. Wait about 30 seconds, then try again.',
  );
});

it.each([
  ['signed-out', 'Please sign in again', true],
  ['no-subscription', 'This account has no Apple Music subscription', false],
  ['unsupported-browser', 'This browser can’t play the songs', false],
  ['offline', 'The music stopped', false],
  ['token-expired', 'Playlister can’t reach Apple Music', false],
  ['other-device', 'The music stopped', false],
  ['unknown', 'The music stopped', false],
] as const)('explains %s', (kind, title, isInformation) => {
  const words = playerWords({ kind: 'failed', failure: { kind } });
  expect(words.title).toBe(title);
  expect(Boolean(words.isInformation)).toBe(isInformation);
});
