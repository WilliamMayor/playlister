import { expect, it } from 'vitest';
import { hasExpired } from './developerToken.ts';
import { makeToken as token } from './fakeMusicKit.ts';

const now = 1_800_000_000_000;

it('reads the expiry time from the token', () => {
  expect(hasExpired(token({ exp: 1_800_000_001 }), now)).toBe(false);
  expect(hasExpired(token({ exp: 1_800_000_000 }), now)).toBe(true);
  // Text that base64url and plain base64 encode differently.
  expect(hasExpired(token({ iss: '???>>>', exp: 1 }), now)).toBe(true);
});

it('leaves a token it cannot read for Apple to judge', () => {
  expect(hasExpired('nonsense', now)).toBe(false);
  expect(hasExpired('a.!!!.c', now)).toBe(false);
  expect(hasExpired(token({}), now)).toBe(false);
  expect(hasExpired(token(null), now)).toBe(false);
});
