import { expect, test } from 'vitest';
import { saveFailureWords } from './saveFailureWords.ts';

test('an unclear save sends her to check for it by name', () => {
  const words = saveFailureWords({ kind: 'save-unconfirmed', name: 'Car' });
  expect(words.title).toBe('We can’t tell if that saved');
  expect(words.body).toContain('Look for “Car” in the Music app');
});

test('part of a playlist says how much is certain and what to do', () => {
  const words = saveFailureWords({
    kind: 'partial-save',
    name: 'Car',
    nextName: 'Car 2',
    saved: 100,
    total: 214,
  });
  expect(words.title).toBe('We could only confirm the first 100 of 214 songs');
  expect(words.body).toContain('complete playlist called “Car 2”');
});

test.each([
  [{ kind: 'offline' }, 'when you’re back online'],
  [{ kind: 'rate-limited' }, 'Wait a minute, then save again'],
  [{ kind: 'rate-limited', retryAfterSeconds: 30 }, 'Wait about 30 seconds,'],
  [{ kind: 'signed-out' }, 'Sign in again, then save'],
  [{ kind: 'no-subscription' }, 'no Apple Music subscription'],
  [{ kind: 'token-expired' }, 'tell the person who runs Playlister'],
  [{ kind: 'unknown' }, 'so you can save again'],
] as const)(
  '%j says it wasn’t saved, and that her work is safe',
  (failure, words) => {
    const { title, body } = saveFailureWords(failure);
    expect(title).toBe('Your playlist wasn’t saved');
    expect(body).toContain(words);
    expect(body).toMatch(/This mix and its name (are|will) still/);
  },
);
