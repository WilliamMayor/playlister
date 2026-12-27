import { expect, it } from 'vitest';
import { createMusicService, defaultMode } from './createMusicService.ts';

it('uses the demo when the build has no Apple token', () => {
  expect(defaultMode(undefined)).toBe('demo');
  expect(defaultMode('')).toBe('demo');
  expect(defaultMode('a-token')).toBe('apple');
});

it('creates the demo service', () => {
  expect(createMusicService('demo', undefined).mode).toBe('demo');
});

it('refuses to create the Apple service without a token', () => {
  expect(() => createMusicService('apple', undefined)).toThrow(/token/);
});
