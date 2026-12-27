import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Pick } from '../picks/picks.ts';
import { suggestName, unusedName } from './names.ts';

const today = new Date(2026, 11, 27);
const roadTrip = { id: 'p', name: 'Road trip' };
const song = (id: string) => makeSong({ id });

describe('the suggested name', () => {
  test('starts with the date', () => {
    expect(suggestName([{ song: song('1') }], [], today)).toBe(
      '27 Dec shuffle',
    );
  });

  test('is numbered once used, so saves can be told apart', () => {
    const used = ['27 Dec shuffle', '27 Dec shuffle 2'];
    expect(suggestName([{ song: song('1') }], used, today)).toBe(
      '27 Dec shuffle 3',
    );
  });

  test('uses the playlist’s name if everything came from one', () => {
    const picked: Pick[] = [
      { song: song('1'), playlist: roadTrip },
      { song: song('2'), playlist: roadTrip },
    ];
    expect(suggestName(picked, [], today)).toBe('Road trip 27 Dec');
    expect(suggestName([...picked, { song: song('3') }], [], today)).toBe(
      '27 Dec shuffle',
    );
  });
});

describe('the suggested name for a playlist with a date in its own', () => {
  const january = new Date(2027, 0, 14);
  const from = (name: string, used: string[] = [], day = january) =>
    suggestName([{ song: song('1'), playlist: { id: 'p', name } }], used, day);

  test.each([
    ['27 Dec shuffle', '14 Jan shuffle'],
    ['27 Dec shuffle 2', '14 Jan shuffle'],
    ['Road trip 27 Dec', 'Road trip 14 Jan'],
    ['Road trip 27 Dec 3', 'Road trip 14 Jan'],
    ['Summer 2026 3 Sept', 'Summer 2026 14 Jan'],
  ])('replaces the date Playlister gave it: %s', (name, next) => {
    expect(from(name)).toBe(next);
  });

  test.each([
    'Summer 2026',
    'Top 40',
    'Christmas 25 December',
    'Born 3 May 1985',
    'Party 3 May 26',
    'Bus 45 Dec',
    '27 Dec',
    'Beach shuffle',
    'Shuffle 2',
  ])('keeps a name that only looks alike: %s', (name) => {
    expect(from(name)).toBe(`${name} 14 Jan`);
  });

  test('knows every month it writes', () => {
    for (let month = 0; month < 12; month++) {
      const first = from('Road trip', [], new Date(2026, month, 5));
      expect(from(first)).toBe('Road trip 14 Jan');
    }
  });

  test('is a different one on the same day, even if that save was elsewhere', () => {
    expect(from('27 Dec shuffle', [], today)).toBe('27 Dec shuffle 2');
    expect(from('27 Dec shuffle 2', ['27 Dec shuffle'], today)).toBe(
      '27 Dec shuffle 3',
    );
    expect(from('27 Dec shuffle 2', [], today)).toBe('27 Dec shuffle 3');
    expect(from('Road trip 27 Dec', [], today)).toBe('Road trip 27 Dec 2');
    expect(from('Road trip 27 Dec 2', [], today)).toBe('Road trip 27 Dec 3');
    expect(from('Road trip', ['Road trip 27 Dec'], today)).toBe(
      'Road trip 27 Dec 2',
    );
  });
});

describe('the next unused name', () => {
  test.each([
    ['Car', [], 'Car'],
    ['Car', ['car '], 'Car 2'],
    ['Car 2', ['Car', 'Car 2'], 'Car 3'],
    ['Summer 2026', ['Summer 2026'], 'Summer 2026 2'],
  ])('%s after %j is %s', (name, used, next) => {
    expect(unusedName(name, used)).toBe(next);
  });
});
