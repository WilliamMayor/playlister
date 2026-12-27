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
