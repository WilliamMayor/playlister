import { expect, test } from 'vitest';
import type { MusicFailure } from '../music/errors.ts';
import { belongsAtTop, failureWords, notAddedReason } from './failureWords.ts';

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
