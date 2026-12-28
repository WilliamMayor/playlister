import { describe, expect, it } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { removeDuplicates } from './duplicates.ts';

function areDuplicates(a: Partial<Song>, b: Partial<Song>) {
  const songs = [makeSong({ id: 'a', ...a }), makeSong({ id: 'b', ...b })];
  return removeDuplicates(songs).songs.length === 1;
}

describe('removeDuplicates', () => {
  it('keeps the first copy and says which song each removed one matched', () => {
    const album = makeSong({ id: 'a', albumId: 'album' });
    const other = makeSong({ id: 'b', title: 'Other' });
    const bestOf = makeSong({ id: 'c', albumId: 'best-of' });
    expect(removeDuplicates([album, other, bestOf])).toEqual({
      songs: [album, other],
      duplicates: [{ song: bestOf, duplicateOf: album }],
    });
  });

  it('matches by ISRC, however it is written and whatever the title', () => {
    expect(
      areDuplicates(
        { title: 'Song', isrc: 'GBAYE0601498' },
        { title: 'Song (From the Film)', isrc: 'gb-aye-06-01498' },
      ),
    ).toBe(true);
  });

  it('matches by title and artist when the ISRC differs or is missing', () => {
    expect(areDuplicates({ isrc: 'ONE' }, { isrc: 'TWO' })).toBe(true);
    expect(areDuplicates({ isrc: 'ONE' }, {})).toBe(true);
    expect(areDuplicates({ isrc: '' }, { title: 'Other', isrc: '' })).toBe(
      false,
    );
  });

  it('matches songs linked only by another copy, in whatever order', () => {
    const a = makeSong({ id: 'a', title: 'Song', isrc: 'ONE' });
    const b = makeSong({ id: 'b', title: 'Song (Film)', isrc: 'ONE' });
    const c = makeSong({ id: 'c', title: 'Song (Film)', isrc: 'TWO' });
    for (const [first, second, third] of [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ] as const) {
      expect(removeDuplicates([first, second, third])).toEqual({
        songs: [first],
        duplicates: [
          { song: second, duplicateOf: first },
          { song: third, duplicateOf: first },
        ],
      });
    }
  });

  describe('two songs with one name on the same album', () => {
    const first = makeSong({
      id: 'first',
      title: 'Interlude',
      albumId: 'album',
      trackNumber: 3,
      isrc: 'ONE',
    });
    const second = makeSong({
      ...first,
      id: 'second',
      trackNumber: 9,
      isrc: 'TWO',
    });

    it('keeps both', () => {
      expect(removeDuplicates([first, second])).toEqual({
        songs: [first, second],
        duplicates: [],
      });
    });

    it('keeps both when they differ only by disc', () => {
      const disc1 = { ...first, discNumber: 1 };
      const disc2 = { ...second, discNumber: 2, trackNumber: 3 };
      expect(areDuplicates(disc1, disc2)).toBe(false);
    });

    it.each<[string, Partial<Song>]>([
      ['the same recording', { isrc: 'ONE' }],
      ['in the same place', { trackNumber: 3 }],
      ['on another album', { albumId: 'live' }],
      ['missing an ISRC', { isrc: undefined }],
      ['missing a track number', { trackNumber: undefined }],
      ['missing an album ID', { albumId: undefined }],
    ])('keeps one if the other is %s', (_, change) => {
      expect(areDuplicates(first, { ...second, ...change })).toBe(true);
    });

    it('keeps one if only a missing disc number could tell them apart', () => {
      const disc2 = { ...second, discNumber: 2, trackNumber: 3 };
      expect(areDuplicates(first, disc2)).toBe(true);
      expect(areDuplicates(disc2, first)).toBe(true);
    });

    it.each<[string, Partial<Song>]>([
      ['an ISRC', { isrc: undefined }],
      ['a track number', { trackNumber: undefined }],
    ])('keeps both when a copy missing %s was added first', (_, change) => {
      const incomplete = makeSong({
        ...first,
        id: 'incomplete',
        trackNumber: 12,
        isrc: 'THREE',
        ...change,
      });
      expect(removeDuplicates([incomplete, first, second])).toEqual({
        songs: [first, second],
        duplicates: [{ song: incomplete, duplicateOf: first }],
      });
    });

    it('keeps both, and no other copy, in whatever order', () => {
      const bestOf = makeSong({
        ...second,
        id: 'best-of',
        albumId: 'best-of',
        trackNumber: 1,
      });
      for (const songs of [
        [first, second, bestOf],
        [first, bestOf, second],
        [bestOf, first, second],
        [bestOf, second, first],
      ]) {
        expect(removeDuplicates(songs)).toEqual({
          songs: songs.filter((song) => song !== bestOf),
          duplicates: [{ song: bestOf, duplicateOf: second }],
        });
      }
    });

    it('keeps one of each when the album is there twice', () => {
      const deluxe = [first, second].map((song) =>
        makeSong({ ...song, id: `deluxe-${song.id}`, albumId: 'deluxe' }),
      );
      expect(removeDuplicates([first, second, ...deluxe])).toEqual({
        songs: [first, second],
        duplicates: [
          { song: deluxe[0], duplicateOf: first },
          { song: deluxe[1], duplicateOf: second },
        ],
      });
    });

    it('still removes a song listed twice', () => {
      expect(removeDuplicates([first, second, first])).toEqual({
        songs: [first, second],
        duplicates: [{ song: first, duplicateOf: first }],
      });
    });
  });

  it('keeps one of a studio and a live track when only the album says live', () => {
    expect(
      areDuplicates(
        { albumId: 'studio', albumTitle: 'Album', trackNumber: 1, isrc: 'ONE' },
        { albumId: 'live', albumTitle: 'Live', trackNumber: 5, isrc: 'TWO' },
      ),
    ).toBe(true);
  });

  it('keeps the same title by another artist', () => {
    expect(areDuplicates({ artist: 'One' }, { artist: 'Two' })).toBe(false);
  });

  it.each([
    ['DON’T STOP', "Don't Stop"],
    ['Déjà Vu', 'Deja  Vu'],
    ['Song (Live)', 'Song - Live'],
  ])('ignores how a title is written: %s and %s', (a, b) => {
    expect(areDuplicates({ title: a }, { title: b })).toBe(true);
  });

  it.each([
    'Song - Remastered',
    'Song - 2011 Remaster',
    'Song - Remastered 2009',
    'Song (Remastered)',
    'Song (2015 Remastered Version)',
    'Song [50th Anniversary Remaster]',
    'Song - Mono / Remastered',
    'Song (Digitally Remastered)',
    'Song (24-Bit Remaster)',
    'Song (24bit Digitally Remastered)',
    'Song (Remastered Album Version)',
    'Song (Remastered LP Version)',
    'Song (Re-mastered)',
    'Song - 2009 Re-Master',
    'Song (New Remaster)',
  ])('matches a remaster: %s', (title) => {
    expect(areDuplicates({ title: 'Song' }, { title })).toBe(true);
  });

  it.each([
    'Song (Live)',
    'Song - Live at Leeds',
    'Song (Live / Remastered)',
    'Song (Live) [2011 Remaster]',
    'Song - Live - 2011 Remaster',
    'Song (Remix)',
    'Song - 2011 Remix',
    'Song (Someone Remix) [Remastered]',
    'Song (Acoustic)',
    'Song (Album Version)',
    'Song (New Version)',
    'Song (Demo)',
    'Song, Pt. 2',
    'Remastered Song',
  ])('keeps a different version: %s', (title) => {
    expect(areDuplicates({ title: 'Song' }, { title })).toBe(false);
  });

  it('matches a live version to its own remaster', () => {
    expect(
      areDuplicates(
        { title: 'Song (Live)' },
        { title: 'Song (Live) [2011 Remaster]' },
      ),
    ).toBe(true);
  });

  it.each([
    ['÷', '×'],
    ['!!!', '???'],
    ['が', 'か'],
    ['Remastered', '2011 Remaster'],
    ['(Remastered)', '(2011 Remaster)'],
    ['', ''],
  ])('does not confuse titles with little to compare: %s and %s', (a, b) => {
    expect(areDuplicates({ title: a }, { title: b })).toBe(false);
  });
});
