import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Album } from '../music/types.ts';
import {
  addSongs,
  albumStatus,
  learnAlbum,
  noPicks,
  type Picks,
  pickRows,
  removeSongs,
} from './picks.ts';

const album: Album = {
  id: 'harbour',
  title: 'Harbour Lights',
  artist: 'Kites',
  trackCount: 3,
};
const songs = ['Low Tide', 'Anchor', 'Gulls'].map((title, index) =>
  makeSong({
    id: `h${index + 1}`,
    title,
    artist: 'Kites',
    albumId: 'harbour',
    albumTitle: 'Harbour Lights',
    trackNumber: index + 1,
  }),
);
const [first, second, third] = songs as [
  (typeof songs)[0],
  (typeof songs)[0],
  (typeof songs)[0],
];
const ids = (picks: Picks) => picks.items.map(({ song }) => song.id);

describe('adding', () => {
  test('never adds a song twice, and leaves it where it was', () => {
    const once = addSongs(noPicks, [second]);
    expect(ids(addSongs(once, songs))).toEqual(['h2', 'h1', 'h3']);
  });

  test('ignores repeats within what is added', () => {
    expect(ids(addSongs(noPicks, [first, first]))).toEqual(['h1']);
  });

  test('returns the same picks when there is nothing new', () => {
    const all = addSongs(noPicks, songs);
    expect(addSongs(all, [first])).toBe(all);
  });
});

test('removes songs by ID', () => {
  const picks = removeSongs(addSongs(noPicks, songs), ['h1', 'h3', 'other']);
  expect(ids(picks)).toEqual(['h2']);
});

describe('how much of an album is picked', () => {
  test('goes by the track count until its songs are known', () => {
    expect(albumStatus(noPicks, album)).toEqual({
      state: 'none',
      picked: 0,
      total: 3,
    });
    expect(albumStatus(addSongs(noPicks, [first]), album)).toEqual({
      state: 'some',
      picked: 1,
      total: 3,
    });
    expect(albumStatus(addSongs(noPicks, songs), album).state).toBe('all');
  });

  test('counts as some when nothing gives the total', () => {
    const { trackCount: _, ...unsized } = album;
    const status = albumStatus(addSongs(noPicks, songs), unsized);
    expect(status).toEqual({ state: 'some', picked: 3, total: undefined });
  });

  test('goes by the songs themselves once known, not the track count', () => {
    const picks = learnAlbum(
      addSongs(noPicks, [first, second]),
      { ...album, trackCount: 12 },
      [first, second],
    );
    expect(albumStatus(picks, { ...album, trackCount: 12 })).toEqual({
      state: 'all',
      picked: 2,
      total: 2,
    });
  });
});

describe('rows', () => {
  const rows = (picks: Picks) =>
    pickRows(picks).map(({ name, detail }) => [name, detail]);

  test('a lone song', () => {
    expect(rows(addSongs(noPicks, [second]))).toEqual([
      ['Anchor', '1 song · Kites'],
    ]);
  });

  test('part of an album, with and without a known total', () => {
    const some = addSongs(noPicks, [first, third]);
    expect(rows(some)).toEqual([['Harbour Lights', '2 songs']]);
    expect(rows(learnAlbum(some, album, songs))).toEqual([
      ['Harbour Lights', '2 of 3 songs'],
    ]);
  });

  test('a whole album, joined by the song picked before it', () => {
    const other = makeSong({ id: 'x', title: 'Other' });
    let picks = addSongs(noPicks, [second, other]);
    picks = learnAlbum(addSongs(picks, songs), album, songs);
    expect(rows(picks)).toEqual([
      ['Harbour Lights', 'Whole album · 3 songs'],
      ['Other', '1 song · Artist'],
    ]);
  });

  test('songs with no album each have their own row', () => {
    const loose = ['a', 'b'].map((id) => makeSong({ id, title: id }));
    expect(rows(addSongs(noPicks, loose))).toHaveLength(2);
  });

  test('a playlist keeps its own row, apart from songs picked before it', () => {
    const picks = addSongs(addSongs(noPicks, [first]), songs, {
      id: 'p',
      name: 'Road trip',
    });
    expect(rows(picks)).toEqual([
      ['Low Tide', '1 song · Kites'],
      ['Road trip', 'Playlist · 2 songs'],
    ]);
  });
});

describe('an album with a song that can’t be played', () => {
  const gone = { ...second, unavailable: true };
  const known = learnAlbum(noPicks, album, [first, gone, third]);

  test('never picks that song', () => {
    expect(ids(addSongs(known, [first, gone, third]))).toEqual(['h1', 'h3']);
    expect(addSongs(known, [gone])).toBe(known);
  });

  test('is all picked without it, and says which it was', () => {
    expect(albumStatus(known, album)).toMatchObject({
      state: 'none',
      total: 2,
      unplayable: ['Anchor'],
    });
    const some = addSongs(known, [first]);
    expect(albumStatus(some, album)).toMatchObject({ state: 'some', total: 2 });
    const all = addSongs(some, [third]);
    expect(albumStatus(all, album)).toMatchObject({ state: 'all', picked: 2 });
  });

  test('is not called whole, and its row says what was left out', () => {
    const [part] = pickRows(addSongs(known, [first]));
    expect(part?.unplayable).toEqual([]);
    const [row] = pickRows(addSongs(known, [first, third]));
    expect(row).toMatchObject({ detail: '2 songs', unplayable: ['Anchor'] });
  });
});
