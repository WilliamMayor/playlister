import { describe, expect, test } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createRandom } from '../shuffle/random.ts';
import {
  crowdedAlbum,
  describeMix,
  describeRepeat,
  leaveNothingOut,
  type Mix,
  mixHues,
  mixIn,
  savedAlbums,
  shuffleMix,
  tooFewOnWords,
  turnOff,
  updateMix,
} from './mix.ts';

const on = (album: string, id: string): Song =>
  makeSong({ id, title: id, albumId: album, albumTitle: album });
const loose = (id: string) => makeSong({ id, title: id });

/** Songs in this order, grouped by their album ID. */
function mixOf(...songs: Song[]): Mix {
  const groups = Map.groupBy(songs, ({ id, albumId }) => albumId ?? id);
  const albums = [...groups.values()];
  return {
    songs,
    hers: songs,
    added: [],
    newIds: new Set(),
    on: songs,
    off: new Set(),
    startedOff: [],
    albums,
    allAlbums: albums,
    duplicates: [],
    live: [],
    covers: [],
    leaveOut: leaveNothingOut,
    method: 'spread',
    from: [],
  };
}

describe('the sentence under the heading', () => {
  test.each<[string, Mix]>([
    [
      '3 songs from one album, mixed.',
      mixOf(on('a', '1'), on('a', '2'), on('a', '3')),
    ],
    ['1 song.', mixOf(on('a', '1'))],
    ['3 songs, mixed.', mixOf(on('a', '1'), on('b', '2'), loose('3'))],
    [
      '4 songs. Songs from the same album are always at least 3 apart.',
      mixOf(on('a', '1'), loose('2'), loose('3'), on('a', '4')),
    ],
    [
      '3 songs. Songs from the same album are never next to each other.',
      mixOf(on('a', '1'), loose('2'), on('a', '3')),
    ],
    ['3 songs, mixed.', mixOf(on('a', '1'), on('a', '2'), loose('3'))],
  ])('%s', (sentence, mix) => {
    expect(describeMix(mix)).toBe(sentence);
  });

  test('uses the smallest gap of any album', () => {
    const mix = mixOf(
      on('a', '1'),
      on('b', '2'),
      loose('3'),
      on('b', '4'),
      on('a', '5'),
    );
    expect(describeMix(mix)).toContain('never next to each other');
  });
});

describe('with new songs in', () => {
  const own = mixOf(on('a', '1'), on('b', '2'), on('a', '3'), on('b', '4'));
  const added = (song: Song, after: number) => ({ song, after });
  const none = new Set<string>();

  test('hers stay in order, and it says how many are new', () => {
    const mix = mixIn(own, [added(on('n', 'n1'), 2)], none);
    expect(mix.songs.map(({ id }) => id)).toEqual(['1', '2', 'n1', '3', '4']);
    expect(mix.hers).toBe(own.songs);
    expect(describeMix(mix)).toBe(
      '5 songs. Songs from the same album are always at least 3 apart. 1 is new.',
    );
    const more = mixIn(
      own,
      [added(on('n', 'n1'), 2), added(on('m', 'n2'), 4)],
      new Set(['n2']),
    );
    expect(describeMix(more)).toContain(
      '1 is new. 1 more is turned off, so it won’t be saved.',
    );
  });

  test('the spacing counts new songs that share an album', () => {
    const beside = mixIn(own, [added(on('b', 'n1'), 2)], none);
    expect(describeMix(beside)).toMatch(/^5 songs, mixed\./);
    const pair = mixIn(
      own,
      [added(on('n', 'n1'), 2), added(on('n', 'n2'), 4)],
      none,
    );
    expect(describeMix(pair)).toContain('at least 3 apart');
  });

  test('they use up no colours, and share that of her album', () => {
    const before = mixHues(own);
    const mix = mixIn(
      own,
      [added(on('n', 'n1'), 2), added(on('b', 'n2'), 4)],
      none,
    );
    const hues = mixHues(mix);
    for (const { id } of own.songs) expect(hues.get(id)).toBe(before.get(id));
    expect(hues.get('n2')).toBe(before.get('2'));
    expect(hues.get('n1')).toBeTypeOf('number');
  });

  test('turning songs on or off keeps the same list', () => {
    const news = [added(on('n', 'n1'), 2)];
    const before = mixIn(own, news, none);
    const after = mixIn(turnOff(own, new Set(['2'])), news, none, before);
    expect(after.songs).toBe(before.songs);
    expect(after.on.map(({ id }) => id)).toEqual(['1', 'n1', '3', '4']);
    const same = mixIn(own, news, none, before);
    expect(same.on).toBe(before.on);
  });
});

describe('an album too big to spread out', () => {
  test('is named when its songs had to go together', () => {
    const mix = mixOf(on('a', '1'), on('a', '2'), on('a', '3'), loose('4'));
    expect(crowdedAlbum(mix)).toBe('a');
  });

  test('is not mentioned when they are apart, or there is only one album', () => {
    expect(
      crowdedAlbum(mixOf(on('a', '1'), loose('2'), on('a', '3'))),
    ).toBeUndefined();
    expect(crowdedAlbum(mixOf(on('a', '1'), on('a', '2')))).toBeUndefined();
  });
});

describe('a completely random mix', () => {
  const random = (mix: Mix): Mix => ({ ...mix, method: 'random' });

  test('never says that one album is to blame for songs going together', () => {
    const mix = mixOf(on('a', '1'), on('a', '2'), on('a', '3'), loose('4'));
    expect(crowdedAlbum(random(mix))).toBeUndefined();
    const half = mixOf(on('a', '1'), on('a', '2'), loose('3'), loose('4'));
    expect(crowdedAlbum(random(half))).toBeUndefined();
  });

  test('says songs are apart only when this order has them apart', () => {
    const picked = ['a', 'b', 'c'].flatMap((album) =>
      [1, 2].map((track) => on(album, `${album}${track}`)),
    );
    const seen = new Set<boolean>();
    for (let seed = 0; seed < 100; seed++) {
      const mix = shuffleMix(
        picked,
        createRandom(seed),
        leaveNothingOut,
        'random',
      );
      const isTogether = mix.songs.some(
        ({ albumId }, index) => albumId === mix.songs[index + 1]?.albumId,
      );
      seen.add(isTogether);
      expect(describeMix(mix) === '6 songs, mixed.').toBe(isTogether);
    }
    expect(seen.size).toBe(2);
  });
});

describe('a repeat left out', () => {
  const dreams = (id: string, place: Partial<Song> = {}) =>
    makeSong({ id, title: 'Dreams', ...place });
  const rumours = { albumId: 'r', albumTitle: 'Rumours' };
  const hits = { albumId: 'h', albumTitle: 'Hits' };

  test.each<[string, Partial<Song>, Partial<Song>, string]>([
    [
      'on two albums',
      rumours,
      hits,
      'is on both Rumours and Hits. Left out the one on Hits.',
    ],
    [
      'on two albums with one name',
      { ...hits, trackNumber: 3 },
      { ...hits, albumId: 'h2', trackNumber: 3 },
      'is on two albums called Hits. Left out one.',
    ],
    [
      'at different places on two albums with one name',
      { ...hits, trackNumber: 3 },
      { ...hits, albumId: 'h2', trackNumber: 9 },
      'is on two albums called Hits. Left out track 9.',
    ],
    [
      'two tracks on one album',
      { ...hits, trackNumber: 3 },
      { ...hits, trackNumber: 9 },
      'is on Hits more than once. Left out track 9.',
    ],
    [
      'two tracks on one album with no ID',
      { albumTitle: 'Hits', trackNumber: 3 },
      { albumTitle: 'Hits', trackNumber: 9 },
      'is on Hits more than once. Left out track 9.',
    ],
    [
      'on two discs of one album',
      { ...hits, discNumber: 1, trackNumber: 3 },
      { ...hits, discNumber: 2, trackNumber: 3 },
      'is on Hits more than once. Left out disc 2, track 3.',
    ],
    [
      'on one album, with no track number for the one left out',
      { ...hits, trackNumber: 3 },
      hits,
      'is on Hits more than once. Left out one.',
    ],
    [
      'on one album with no title',
      { albumId: 'h', trackNumber: 3 },
      { albumId: 'h', trackNumber: 9 },
      'is on one album more than once. Left out track 9.',
    ],
    [
      'one track under two IDs',
      { ...hits, trackNumber: 3 },
      { ...hits, trackNumber: 3 },
      'was in your picks more than once. Left out one.',
    ],
    [
      'perhaps one track, on an album with no ID',
      { albumTitle: 'Hits' },
      { albumTitle: 'Hits', trackNumber: 9 },
      'was in your picks more than once. Left out one.',
    ],
    [
      'kept from an unknown album',
      {},
      hits,
      'was in your picks more than once. Left out the one on Hits.',
    ],
    [
      'left out of an unknown album',
      rumours,
      {},
      'was in your picks more than once. Left out one.',
    ],
    [
      'with no album known',
      {},
      {},
      'was in your picks more than once. Left out one.',
    ],
  ])('%s', (_, kept, left, line) => {
    const duplicate = {
      song: dreams('left', left),
      duplicateOf: dreams('kept', kept),
    };
    expect(describeRepeat(duplicate)).toBe(`“Dreams” ${line}`);
  });

  test.each<[string, Partial<Song>, Partial<Song>, string]>([
    [
      'on two albums',
      rumours,
      hits,
      'is the same song as “Dreams” on Rumours. Left out the one on Hits.',
    ],
    [
      'on one album',
      { ...hits, trackNumber: 3 },
      { ...hits, trackNumber: 9 },
      'is the same song as “Dreams” on Hits. Left out “Dreams (Remastered)”.',
    ],
    [
      'kept from an unknown album',
      {},
      hits,
      'is the same song as “Dreams”. Left out the one on Hits.',
    ],
    [
      'left out of an unknown album',
      rumours,
      {},
      'is the same song as “Dreams” on Rumours. Left out “Dreams (Remastered)”.',
    ],
  ])('names both titles if they differ: %s', (_, kept, left, line) => {
    const duplicate = {
      song: dreams('left', { ...left, title: 'Dreams (Remastered)' }),
      duplicateOf: dreams('kept', kept),
    };
    expect(describeRepeat(duplicate)).toBe(`“Dreams (Remastered)” ${line}`);
  });

  test('ignores case and punctuation when comparing titles', () => {
    const song = dreams('left', { ...hits, title: 'Don’t Stop' });
    const duplicateOf = dreams('kept', { ...rumours, title: "Don't stop" });
    expect(describeRepeat({ song, duplicateOf })).toBe(
      '“Don’t Stop” is on both Rumours and Hits. Left out the one on Hits.',
    );
  });

  test('is the copy that is not in the mix', () => {
    const picked = [dreams('1', hits), dreams('2', rumours)];
    const { songs, duplicates } = shuffleMix(
      picked,
      createRandom(1),
      leaveNothingOut,
      'spread',
    );
    expect(songs.map(({ albumTitle }) => albumTitle)).toEqual(['Hits']);
    expect(duplicates.map(describeRepeat)).toEqual([
      '“Dreams” is on both Hits and Rumours. Left out the one on Rumours.',
    ]);
  });
});

describe('shuffling', () => {
  test('gives a new order every time, even for two songs', () => {
    const picked = [on('a', '1'), on('a', '2')];
    const random = createRandom(1);
    let mix = shuffleMix(picked, random, leaveNothingOut, 'spread');
    for (let time = 0; time < 20; time++) {
      const next = shuffleMix(picked, random, leaveNothingOut, 'spread', mix);
      expect(next.songs).not.toEqual(mix.songs);
      mix = next;
    }
  });

  test.each<[string, Song[]]>([
    ['two songs', [loose('1'), loose('2')]],
    ['three from one album', [on('a', '1'), on('a', '2'), on('a', '3')]],
    ['an album with one other song', [on('a', '1'), loose('2'), on('a', '3')]],
    ['a repeat', [loose('1'), loose('2'), { ...loose('3'), title: '1' }]],
  ])('never leaves songs in the order they came in: %s', (_, picked) => {
    const random = createRandom(1);
    for (let time = 0; time < 50; time++) {
      const { songs } = shuffleMix(picked, random, leaveNothingOut, 'spread');
      expect(songs).not.toEqual(picked.filter((song) => songs.includes(song)));
    }
  });

  test('avoids both that order and the last one, if it can', () => {
    const picked = [loose('1'), loose('2'), loose('3')];
    const random = createRandom(1);
    let mix = shuffleMix(picked, random, leaveNothingOut, 'spread');
    for (let time = 0; time < 50; time++) {
      const next = shuffleMix(picked, random, leaveNothingOut, 'spread', mix);
      expect(next.songs).not.toEqual(mix.songs);
      expect(next.songs).not.toEqual(picked);
      mix = next;
    }
  });

  test('ends when there is only one order', () => {
    const one = shuffleMix(
      [loose('1')],
      Math.random,
      leaveNothingOut,
      'spread',
    );
    expect(
      shuffleMix([loose('1')], Math.random, leaveNothingOut, 'spread', one)
        .songs,
    ).toHaveLength(1);
  });

  test('colours each song as its album is among her picks', () => {
    const picked = [on('a', '1'), on('b', '2'), on('a', '3'), loose('4')];
    const mix = shuffleMix(picked, createRandom(1), leaveNothingOut, 'spread');
    const hues = mixHues(mix);
    expect(['1', '2', '3', '4'].map((id) => hues.get(id))).toEqual([
      200,
      337.5,
      200,
      undefined,
    ]);
  });
});

describe('with songs turned off', () => {
  const without = (mix: Mix, ...ids: string[]) => turnOff(mix, new Set(ids));
  const ids = (songs: readonly Song[]) => songs.map(({ id }) => id);

  test('keeps every song in its place, and lists those that are on', () => {
    const mix = mixOf(loose('1'), loose('2'), loose('3'));
    const next = without(mix, '2', 'not in the mix');
    expect(next.songs).toBe(mix.songs);
    expect(ids(next.on)).toEqual(['1', '3']);
    expect([...next.off]).toEqual(['2']);
    expect(without(next, '2')).toBe(next);
    expect(without(next).on).toBe(mix.songs);
  });

  const spread = mixOf(
    on('a', '1'),
    on('b', '2'),
    on('a', '3'),
    on('c', '4'),
    on('b', '5'),
    on('d', '6'),
  );
  const together =
    ' Some from the same album are now together. Shuffle again to spread them out.';

  test.each<[string, Mix]>([
    ['Every song is turned off.', without(spread, ...ids(spread.songs))],
    [
      '1 song. 5 more are turned off, so they won’t be saved.',
      without(spread, '2', '3', '4', '5', '6'),
    ],
    [
      '5 songs. Songs from the same album are never next to each other. 1 more is turned off, so it won’t be saved.',
      without(spread, '3'),
    ],
    [
      `5 songs, mixed.${together} 1 more is turned off, so it won’t be saved.`,
      without(spread, '2'),
    ],
    [
      '5 songs, mixed. 1 more is turned off, so it won’t be saved.',
      without({ ...spread, method: 'random' }, '2'),
    ],
    [
      '3 songs, mixed. 3 more are turned off, so they won’t be saved.',
      // Two of three from one album can’t be blamed on the order.
      without(spread, '2', '5', '6'),
    ],
    [
      '2 songs from one album, mixed. 4 more are turned off, so they won’t be saved.',
      without(spread, '1', '3', '4', '6'),
    ],
  ])('says: %s', (sentence, mix) => {
    expect(describeMix(mix)).toBe(sentence);
  });

  test('says when turning songs back on puts an album together', () => {
    const mix = {
      ...mixOf(
        on('a', '1'),
        loose('2'),
        loose('3'),
        on('b', '4'),
        on('b', '5'),
      ),
      startedOff: ['5'],
    };
    expect(describeMix(mix)).toBe(`5 songs, mixed.${together}`);
  });

  test('mostly one album goes once it is no longer true, but never appears', () => {
    const mix = mixOf(
      on('a', '1'),
      on('a', '2'),
      on('b', '3'),
      on('a', '4'),
      on('b', '5'),
      on('a', '6'),
    );
    expect(crowdedAlbum(mix)).toBe('a');
    expect(crowdedAlbum(without(mix, '5'))).toBe('a');
    // Now b has more than half, and is side by side.
    expect(crowdedAlbum(without(mix, '1', '2', '4'))).toBeUndefined();
    expect(crowdedAlbum(without(mix, '1'))).toBeUndefined();
    expect(crowdedAlbum(without(mix, '3', '5'))).toBeUndefined();

    const apart = mixOf(on('a', '1'), loose('2'), on('a', '3'));
    expect(crowdedAlbum(without(apart, '2'))).toBeUndefined();
  });

  test('is decided by the songs that were on when the order was made', () => {
    const picked = [
      ...['1', '2', '3', '4'].map((id) => on('a', id)),
      loose('5'),
      loose('6'),
      loose('7'),
    ];
    const off = new Set(['5', '6']);
    const mix = shuffleMix(
      picked,
      createRandom(1),
      leaveNothingOut,
      'spread',
      undefined,
      off,
    );
    expect(crowdedAlbum(mix)).toBe('a');
    expect(describeMix(mix)).toBe(
      '5 songs, mixed. 2 more are turned off, so they won’t be saved.',
    );
  });

  test('a new order spreads out only those that are on, with the rest last', () => {
    const picked = [
      ...['1', '2', '3'].map((id) => on('a', id)),
      ...['4', '5', '6'].map((id) => on('b', id)),
      ...['7', '8', '9'].map((id) => on('c', id)),
    ];
    const random = createRandom(1);
    const first = without(
      shuffleMix(picked, random, leaveNothingOut, 'spread'),
      '7',
      '8',
      '9',
    );
    const wasOff = ids(first.songs).filter((id) => first.off.has(id));
    for (let time = 0; time < 20; time++) {
      const next = shuffleMix(
        picked,
        random,
        leaveNothingOut,
        'spread',
        first,
        first.off,
      );
      expect(ids(next.songs.slice(6))).toEqual(wasOff);
      expect(next.on).toEqual(next.songs.slice(0, 6));
      expect(ids(next.on)).not.toEqual(ids(first.on));
      expect(describeMix(next)).toContain('never next to each other');
      expect(mixHues(next)).toEqual(mixHues(first));
    }
  });

  test('a song stays off when another copy of it takes its place', () => {
    const [kept, copy] = [on('a', '1'), { ...on('b', '2'), title: '1' }];
    const mix = shuffleMix(
      [kept, copy, loose('3')],
      createRandom(1),
      leaveNothingOut,
      'spread',
      undefined,
      new Set([copy.id]),
    );
    expect([...mix.off]).toEqual([kept.id]);
  });

  test('changing a choice that takes nothing out keeps the order', () => {
    const picked = [loose('1'), loose('2'), loose('3')];
    const random = createRandom(1);
    const mix = without(
      shuffleMix(picked, random, leaveNothingOut, 'spread'),
      '2',
    );
    const live = { live: true, covers: false };
    const next = updateMix(picked, random, live, 'spread', mix, mix.off);
    expect(next.songs).toBe(mix.songs);
    expect(next.on).toBe(mix.on);
    expect([...next.off]).toEqual(['2']);
  });

  test('says why too few are on', () => {
    const mix = mixOf(loose('Low Tide'), loose('2'));
    expect(tooFewOnWords(mix)).toBeUndefined();
    expect(tooFewOnWords(without(mix, '2'))).toBe(
      'Only “Low Tide” is on. A mix needs at least two songs.',
    );
    expect(tooFewOnWords(without(mix, '2', 'Low Tide'))).toBe(
      'Every song is off. A mix needs at least two songs.',
    );
    // One song she picked by itself is fine, as before.
    expect(tooFewOnWords(mixOf(loose('1')))).toBeUndefined();
  });

  test('saved songs keep their colours', () => {
    const mix = without(
      mixOf(on('a', '1'), loose('2'), on('b', '3'), on('c', '4')),
      '1',
      '2',
    );
    const saved = mixHues({ albums: savedAlbums(mix) });
    expect([...saved.keys()]).toEqual(['3', '4']);
    for (const [id, hue] of saved) expect(hue).toBe(mixHues(mix).get(id));
  });
});
