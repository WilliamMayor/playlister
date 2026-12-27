import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import { addSongs, learnAlbum, noPicks } from './picks.ts';
import { loadPicks, savePicks } from './storedPicks.ts';

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const song = makeSong({ id: 's', albumId: 'a', trackNumber: 2 });
const album = { id: 'a', title: 'Album', artist: 'Artist' };
const KEY = 'playlister:picks:demo';

test('gives back what was saved', () => {
  const storage = memory();
  const picks = learnAlbum(
    addSongs(noPicks, [song], { id: 'p', name: 'Road trip' }),
    album,
    [song],
  );
  savePicks(storage, 'demo', picks);
  expect(loadPicks(storage, 'demo')).toEqual(picks);
});

test('remembers which songs on an album can’t be played', () => {
  const storage = memory();
  const gone = makeSong({ id: 'g', title: 'Gone', unavailable: true });
  const picks = learnAlbum(addSongs(noPicks, [song]), album, [song, gone]);
  savePicks(storage, 'apple', picks);
  expect(loadPicks(storage, 'apple')).toEqual(picks);
});

test('keeps demo and real picks apart', () => {
  const storage = memory();
  savePicks(storage, 'demo', addSongs(noPicks, [song]));
  expect(loadPicks(storage, 'apple')).toEqual(noPicks);
});

test('forgets albums with nothing picked, so storage does not grow', () => {
  const storage = memory();
  savePicks(storage, 'demo', learnAlbum(noPicks, album, [song]));
  expect(loadPicks(storage, 'demo')).toEqual(noPicks);
});

describe('starts empty when stored data is damaged', () => {
  const good = { song: { id: 's', title: 't', artist: 'a' } };
  test.each([
    ['cut short', '{"version":1,"items":[{"so'],
    ['null', 'null'],
    ['a different shape', '[]'],
    ['an unknown version', JSON.stringify({ version: 9, items: [good] })],
    ['no items', JSON.stringify({ version: 1, albums: [] })],
    ['an item that is null', stored([null])],
    ['a song with no title', stored([{ song: { id: 's', artist: 'a' } }])],
    ['a wrong type', stored([{ song: { ...good.song, albumTitle: {} } }])],
    ['a damaged playlist', stored([{ ...good, playlist: { id: 1 } }])],
    ['a damaged album', stored([good], [['a', { title: 'x', songIds: 3 }]])],
    [
      'damaged unplayable songs',
      stored([good], [['a', { title: 'x', songIds: [], unplayable: [1] }]]),
    ],
  ])('%s', (_, text) => {
    expect(loadPicks(memory({ [KEY]: text }), 'demo')).toEqual(noPicks);
  });

  function stored(items: unknown[], albums: unknown[] = []) {
    return JSON.stringify({ version: 1, items, albums });
  }
});

test('drops repeats in stored data', () => {
  const item = { song: { id: 's', title: 't', artist: 'a' } };
  const text = JSON.stringify({ version: 1, items: [item, item], albums: [] });
  expect(loadPicks(memory({ [KEY]: text }), 'demo').items).toHaveLength(1);
});

test('carries on when storage is blocked or full', () => {
  const blocked = {
    getItem(): string {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('full');
    },
  };
  expect(loadPicks(blocked, 'demo')).toEqual(noPicks);
  expect(() => savePicks(blocked, 'demo', noPicks)).not.toThrow();
});
