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
