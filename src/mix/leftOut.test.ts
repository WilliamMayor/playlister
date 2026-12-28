import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createRandom } from '../shuffle/random.ts';
import {
  countLeftOut,
  describeChoice,
  describeOptions,
  leftOutGroups,
  leftOutHeading,
  shuffledAgain,
  tooFewWords,
} from './leftOut.ts';
import {
  hasTooFew,
  type LeaveOut,
  type Mix,
  mixIn,
  shuffleMix,
  turnOff,
  updateMix,
} from './mix.ts';

const song = (title: string, albumTitle = 'Rumours'): Song =>
  makeSong({ id: `${title} on ${albumTitle}`, title, albumTitle });
const neither = { live: false, covers: false };
const live = { live: true, covers: false };
const covers = { live: false, covers: true };
const both = { live: true, covers: true };

const mixOf = (songs: Song[], leaveOut: LeaveOut) =>
  shuffleMix(songs, createRandom(1), leaveOut, 'spread');
const change = (songs: Song[], leaveOut: LeaveOut, mix: Mix) =>
  updateMix(songs, createRandom(2), leaveOut, 'spread', mix);
const titles = ({ songs }: Pick<Mix, 'songs'>) =>
  songs.map(({ title }) => title).sort();

const plain = ['Dreams', 'Songbird', 'The Chain'].map((title) => song(title));

describe('leaving songs out', () => {
  const picked = [
    ...plain,
    song('Dreams (Live)', 'Boxed Set'),
    song('Dreams (Cover Version)'),
    song('Sara (Live) [Karaoke Version]'),
  ];

  test('takes out only what each choice names', () => {
    expect(mixOf(picked, neither).songs).toHaveLength(6);
    expect(titles(mixOf(picked, live))).toEqual([
      'Dreams',
      'Dreams (Cover Version)',
      'Songbird',
      'The Chain',
    ]);
    expect(titles(mixOf(picked, covers))).toEqual([
      'Dreams',
      'Dreams (Live)',
      'Songbird',
      'The Chain',
    ]);
    expect(titles(mixOf(picked, both))).toEqual(titles({ songs: plain }));
  });

  test('lists a song labelled both ways once, but counts it for both', () => {
    const mix = mixOf(picked, both);
    expect(mix.live).toHaveLength(2);
    expect(mix.covers).toHaveLength(1);
    expect(countLeftOut(mix, 'live')).toBe(2);
    expect(countLeftOut(mix, 'covers')).toBe(2);
    expect(countLeftOut(mixOf(picked, live), 'covers')).toBe(0);
  });

  test('keeps the studio copy, whichever was picked first', () => {
    // The titles match, so without a choice one is a repeat of the other.
    const studio = song('Dreams');
    const concert = song('Dreams', 'Live in Boston');
    for (const pair of [
      [studio, concert],
      [concert, studio],
    ]) {
      const songs = [...pair, song('Sara')];
      expect(mixOf(songs, neither).duplicates).toHaveLength(1);
      const mix = mixOf(songs, live);
      expect(mix.songs).toContain(studio);
      expect(mix.live).toEqual([concert]);
      expect(mix.duplicates).toEqual([]);
    }
  });

  test('keeps the order if the same songs are in the mix', () => {
    const concert = song('Dreams', 'Live in Boston');
    const picks = [...plain, concert];
    const before = mixOf(picks, neither);
    const after = change(picks, live, before);
    expect(after.songs).toBe(before.songs);
    expect(after).toMatchObject({ live: [concert], duplicates: [] });
    expect(change(plain, both, mixOf(plain, neither)).leaveOut).toEqual(both);
  });
});

describe('the list', () => {
  test('gives each reason', () => {
    const mix = mixOf(
      [
        song('Harbour Lights (Live)'),
        song('Low Tide', 'Night Bus: Live at the Pier'),
        song('Dreams (Cover Version)'),
        song('Dreams (Karaoke Version)'),
        song('Dreams (Tribute Version)'),
        song('Dreams', 'A Tribute to June & the Lanterns'),
        song('Dreams', 'Piano Covers'),
        song('Dreams', 'Karaoke Hits'),
        song('Dreams'),
        song('Dreams', 'Greatest Hits'),
      ],
      both,
    );
    expect(
      leftOutGroups(mix).map(({ name, lines }) => [
        name,
        ...lines.map(({ text }) => text),
      ]),
    ).toEqual([
      [
        'Live recordings',
        '“Harbour Lights (Live)” is labelled live in its title.',
        '“Low Tide” is on Night Bus: Live at the Pier, an album labelled live.',
      ],
      [
        'Covers',
        '“Dreams (Cover Version)” is labelled as a cover in its title.',
        '“Dreams (Karaoke Version)” is labelled as karaoke in its title.',
        '“Dreams (Tribute Version)” is labelled as a tribute in its title.',
        '“Dreams” is on A Tribute to June & the Lanterns, an album labelled as a tribute.',
        '“Dreams” is on Piano Covers, an album labelled as covers.',
        '“Dreams” is on Karaoke Hits, an album labelled as karaoke.',
      ],
      [
        'Repeats',
        '“Dreams” is on both Rumours and Greatest Hits. Left out the one on Greatest Hits.',
      ],
    ]);
    expect(leftOutHeading(mix)).toBe('9 songs left out');
  });

  test('is headed by what it holds', () => {
    const repeat = [song('Dreams'), song('Dreams', 'Greatest Hits')];
    expect(leftOutHeading(mixOf(repeat, live))).toBe('1 repeat left out');
    const concert = [...plain, song('Sara (Live)')];
    expect(leftOutHeading(mixOf(concert, live))).toBe('1 song left out');
    expect(leftOutGroups(mixOf(plain, both))).toEqual([]);
  });
});

describe('too few songs', () => {
  const tide = song('Low Tide');
  const concert = song('Sara (Live)');
  const cover = song('Dreams (Cover)');

  test.each<[string, Song[], LeaveOut, string, string]>([
    [
      'one',
      [tide, concert],
      live,
      'Only “Low Tide” is left',
      'live recordings',
    ],
    [
      'none',
      [concert, song('Sun (Live)')],
      live,
      'No songs are left',
      'live recordings',
    ],
    [
      'both',
      [tide, concert, cover],
      both,
      'Only “Low Tide” is left',
      'live recordings and covers',
    ],
    [
      'only one takes any',
      [tide, cover],
      both,
      'Only “Low Tide” is left',
      'covers',
    ],
    [
      'with repeats',
      [tide, song('Low Tide', 'Best Of'), concert],
      live,
      'Only “Low Tide” is left',
      'live recordings and repeats',
    ],
  ])('%s', (_, songs, leaveOut, title, reasons) => {
    const mix = mixOf(songs, leaveOut);
    expect(hasTooFew(mix)).toBe(true);
    expect(tooFewWords(mix)).toEqual({
      title,
      body: `That’s after leaving out ${reasons}. A mix needs at least two songs. Untick a choice below, or add more music.`,
    });
  });

  test('is not said when her choices took nothing out', () => {
    expect(hasTooFew(mixOf([tide], both))).toBe(false);
    expect(hasTooFew(mixOf([tide, song('Low Tide', 'Best Of')], both))).toBe(
      false,
    );
  });
});

describe('what is spoken', () => {
  const concert = song('Sara (Live)');
  const cover = song('Sara (Cover)');
  const hidden = song('Dreams', 'Live in Boston');

  test.each<[string, Song[], LeaveOut, LeaveOut, 'live' | 'covers', string]>([
    [
      'live left out',
      [...plain, concert],
      neither,
      live,
      'live',
      '1 live recording left out. Shuffled again, 3 songs.',
    ],
    [
      'covers left out',
      [...plain, cover, song('Sun (Cover)')],
      neither,
      covers,
      'covers',
      '2 covers left out. Shuffled again, 3 songs.',
    ],
    [
      'no live',
      plain,
      neither,
      live,
      'live',
      'None of these songs are labelled live. The order hasn’t changed.',
    ],
    [
      'no covers',
      plain,
      neither,
      covers,
      'covers',
      'None of these songs are labelled as covers. The order hasn’t changed.',
    ],
    [
      'live back',
      [...plain, concert],
      live,
      neither,
      'live',
      'Live recordings are back in. Shuffled again, 4 songs.',
    ],
    [
      'covers back',
      [...plain, cover],
      covers,
      neither,
      'covers',
      'Covers are back in. Shuffled again, 4 songs.',
    ],
    ['nothing back', plain, live, neither, 'live', 'The order hasn’t changed.'],
    [
      'only a repeat',
      [...plain, hidden],
      neither,
      live,
      'live',
      '1 live recording left out. The order hasn’t changed.',
    ],
    [
      'too few, which has its own message',
      [concert, cover],
      neither,
      live,
      'live',
      '',
    ],
    [
      'too few already',
      [concert, plain[0] as Song],
      live,
      both,
      'covers',
      'None of these songs are labelled as covers.',
    ],
    [
      'enough again',
      [concert, plain[0] as Song],
      live,
      neither,
      'live',
      'Live recordings are back in. Shuffled again, 2 songs.',
    ],
  ])('%s', (_, songs, from, to, choice, words) => {
    const before = mixOf(songs, from);
    expect(describeChoice(choice, before, change(songs, to, before))).toBe(
      words,
    );
  });

  test('counts only songs that are on', () => {
    const mix = mixOf(plain, neither);
    const [first, second] = mix.songs.map(({ id }) => id) as [string, string];
    expect(shuffledAgain(turnOff(mix, new Set([first])))).toBe(
      'Shuffled again, 2 songs.',
    );
    expect(shuffledAgain(turnOff(mix, new Set([first, second])))).toBe(
      `Shuffled again, 1 song. Only “${mix.songs[2]?.title}” is on. A mix needs at least two songs.`,
    );
  });
});

describe('with new songs in the mix', () => {
  const add = (own: Mix, title: string) =>
    mixIn(own, [{ song: song(title, 'Undertow'), after: 2 }], new Set());

  test('speaks of her songs, as new ones aren’t counted', () => {
    const own = mixOf(plain, neither);
    const next = change(plain, live, own);
    // The new one was live, so another took its place.
    expect(
      describeChoice(
        'live',
        add(own, 'Tidewrack (Live)'),
        add(next, 'Tidewrack'),
      ),
    ).toBe(
      'None of your songs are labelled live. Your own songs are in the same order.',
    );
  });

  test('says that hers were shuffled, if they were', () => {
    const songs = [...plain, song('Dreams (Live)', 'Boxed Set')];
    const own = mixOf(songs, neither);
    const next = change(songs, live, own);
    expect(
      describeChoice('live', add(own, 'Tidewrack'), add(next, 'Tidewrack')),
    ).toBe('1 live recording left out. Shuffled again, 4 songs.');
  });
});

test.each([
  ['Spread out, nothing left out', neither, 'spread'],
  ['Completely random, live recordings left out', live, 'random'],
  ['Spread out, covers left out', covers, 'spread'],
  ['Spread out, live recordings and covers left out', both, 'spread'],
] as const)('the choices in use: %s', (words, leaveOut, method) => {
  expect(describeOptions(leaveOut, method)).toBe(words);
});
