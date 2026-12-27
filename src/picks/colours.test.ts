import { expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import { colourPicks, hueFromId } from './colours.ts';

const on = (albumId: string, id: string) =>
  makeSong({ id, title: id, albumId, albumTitle: albumId });

test('gives each album the next colour, in the order picked, as blocks', () => {
  const colours = colourPicks([on('a', '1'), on('b', '2'), on('a', '3')]);
  expect(colours.bars).toEqual([200, 200, 337.5]);
  expect(colours.albums.get('b')).toBe(337.5);
});

test('a song with no album is neutral and uses up no colour', () => {
  const loose = makeSong({ id: 'x', title: 'Loose' });
  const colours = colourPicks([loose, on('a', '1')]);
  expect(colours.bars).toContain(undefined);
  expect(colours.albums.get('a')).toBe(200);
  expect(colours.songs.has('x')).toBe(false);
});

test('a song with only a title takes the colour of that album', () => {
  const titled = makeSong({ id: 'x', title: 'X', albumTitle: 'a' });
  expect(colourPicks([on('a', '1'), titled]).songs.get('x')).toBe(200);
});

test('leaves repeats out of the strip, as the shuffle will', () => {
  const again = { ...on('b', '2'), title: '1' };
  expect(colourPicks([on('a', '1'), again]).bars).toHaveLength(1);
});

test('a colour from an ID is always the same', () => {
  expect(hueFromId('123')).toBe(hueFromId('123'));
  expect(hueFromId('123')).not.toBe(hueFromId('124'));
});

test('albums with IDs a few apart look different', () => {
  const [a, b] = [hueFromId('1097862870'), hueFromId('1097862871')];
  const apart = Math.abs(a - b);
  expect(Math.min(apart, 360 - apart)).toBeGreaterThan(90);
});
