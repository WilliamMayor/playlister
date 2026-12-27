import { expect, test } from 'vitest';
import type { MusicFailure } from '../music/errors.ts';
import {
  belongsAtTop,
  failureWords,
  notAddedReason,
  playlistNotAddedReason,
} from './failureWords.ts';

test("says how long to wait when Apple does, or else 'a minute'", () => {
  const wait = (failure: MusicFailure) => failureWords(failure).body;
  expect(wait({ kind: 'rate-limited' })).toContain('Wait a minute,');
  expect(wait({ kind: 'rate-limited', retryAfterSeconds: 30 })).toContain(
    'Wait about 30 seconds,',
  );
});

test.each<[MusicFailure['kind'], string]>([
  ['signed-out', 'Please sign in again'],
  ['no-subscription', 'This account has no Apple Music subscription'],
  ['sign-in-cancelled', 'You’re not signed in'],
  ['token-expired', 'Playlister can’t reach Apple Music'],
])('%s is explained at the top, not beside the album', (kind, title) => {
  const failure = { kind } as MusicFailure;
  expect(failureWords(failure).title).toBe(title);
  expect(belongsAtTop(failure)).toBe(true);
  expect(notAddedReason(failure)).toBe('');
});

test('says her picks are unchanged when a playlist fails', () => {
  expect(playlistNotAddedReason({ kind: 'offline' })).toBe(
    'You seem to be offline. Your picks haven’t changed. Try again when you’re back online.',
  );
  expect(
    playlistNotAddedReason({ kind: 'rate-limited', retryAfterSeconds: 30 }),
  ).toBe(
    'Apple is asking us to slow down. Your picks haven’t changed. Wait about 30 seconds, then try again.',
  );
  expect(playlistNotAddedReason({ kind: 'unknown' })).toBe(
    'Something went wrong. Your picks haven’t changed. Try again in a moment.',
  );
});
