import { describe, expect, it } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createRandom } from './random.ts';
import { type ShuffleMethod, shuffleSongs } from './shuffle.ts';

const RUNS = 1000;

/** One album per size given, called A, B, C and so on. */
function makeMix(...sizes: number[]): Song[] {
  return sizes.flatMap((size, index) => {
    const albumId = String.fromCodePoint(65 + index);
    return Array.from({ length: size }, (_, track) =>
      makeSong({
        id: `${albumId}${track + 1}`,
        title: `Album ${index} song ${track + 1}`,
        albumId,
        trackNumber: track + 1,
      }),
    );
  });
}

const makeSingles = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    makeSong({ id: `single${index}`, title: `Single ${index}` }),
  );

const order = (songs: readonly Song[], seed: number) =>
  shuffleSongs(songs, createRandom(seed)).songs;

function runs(songs: readonly Song[], count = RUNS) {
  return Array.from({ length: count }, (_, seed) => order(songs, seed));
}

/** Smallest distance between any two songs that `related` picks out. */
function closest(
  songs: readonly Song[],
  related: (a: Song, b: Song) => boolean,
) {
  let smallest = Number.POSITIVE_INFINITY;
  songs.forEach((a, i) => {
    songs.slice(i + 1).forEach((b, offset) => {
      if (related(a, b)) smallest = Math.min(smallest, offset + 1);
    });
  });
  return smallest;
}

const sameAlbum = (a: Song, b: Song) =>
  a.albumId !== undefined && a.albumId === b.albumId;
const neighbours = (a: Song, b: Song) =>
  sameAlbum(a, b) &&
  Math.abs((a.trackNumber ?? 0) - (b.trackNumber ?? 0)) === 1;

const ids = (songs: readonly Song[]) => songs.map(({ id }) => id);

describe('shuffleSongs', () => {
  it('returns every distinct song once and lists the duplicates', () => {
    const mix = makeMix(5, 3, 1);
    const copy = makeSong({
      id: 'copy',
      title: mix[0]?.title,
      albumId: 'best-of',
    });
    const input = [...mix, copy];
    const result = shuffleSongs(input, createRandom(1));
    expect(ids(result.songs).sort()).toEqual(ids(mix).sort());
    expect(result.duplicates).toEqual([{ song: copy, duplicateOf: mix[0] }]);
    expect(input).toEqual([...mix, copy]);
  });

  it('returns the album groups it used, in the order given', () => {
    const inOrder = [
      makeSong({ id: '1', title: 'One', albumId: 'x', albumTitle: 'Hits' }),
      makeSong({ id: '2', title: 'Two', albumId: 'y', albumTitle: 'Hits' }),
      makeSong({ id: '3', title: 'Three', albumTitle: 'Hits' }),
      makeSong({ id: '4', title: 'Four' }),
      makeSong({ id: '5', title: 'One', albumId: 'z' }),
    ];
    const groups = Array.from({ length: 20 }, (_, seed) =>
      shuffleSongs(inOrder, createRandom(seed)).albums.map(({ songs }) =>
        ids(songs),
      ),
    );
    for (const group of groups)
      expect(group).toEqual([['1', '3'], ['2'], ['4']]);
  });

  it('gives the same order for the same seed and another for each other', () => {
    const mix = makeMix(12, 12, 12, 12, 12);
    expect(order(mix, 5)).toEqual(order(mix, 5));
    const orders = new Set(runs(mix).map((songs) => ids(songs).join()));
    expect(orders.size).toBe(RUNS);
  });

  describe('with 5 albums of 12 songs', () => {
    const results = runs(makeMix(12, 12, 12, 12, 12));

    it('keeps an album at least 3 places apart', () => {
      const gaps = results.map((songs) => closest(songs, sameAlbum));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(3);
    });

    it('keeps neighbouring tracks at least 6 places apart', () => {
      const gaps = results.map((songs) => closest(songs, neighbours));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(6);
    });

    it('can start with any song', () => {
      expect(new Set(results.map(([first]) => first?.id)).size).toBe(60);
    });

    it('does not rotate through the albums', () => {
      for (const songs of results) {
        const repeats = songs.filter(
          (song, index) => song.albumId === songs[index - 5]?.albumId,
        );
        // A fixed rotation of 5 albums would repeat 55 times.
        expect(repeats.length).toBeLessThan(40);
      }
    });
  });

  it.each([
    [[2, 1]],
    [[2, 2]],
    [[3, 2]],
    [[6, 6]],
    [[7, 6]],
    [[12, 6, 5]],
    [[10, 5, 5]],
    [[15, 14, 1]],
    [[4, 4, 4]],
    [[20, 9, 3, 3, 2, 1, 1]],
  ])('never puts an album side by side when avoidable: %j', (sizes) => {
    const mix = makeMix(...sizes);
    for (const songs of runs(mix)) {
      expect(songs).toHaveLength(mix.length);
      expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(2);
    }
  });

  it('spreads a small album across a long list', () => {
    const mix = [...makeMix(4), ...makeSingles(56)];
    for (const songs of runs(mix, 200)) {
      expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(9);
    }
  });

  it.each([4, 5, 7, 12, 40])(
    'never puts neighbouring tracks together in one album of %i',
    (size) => {
      for (const songs of runs(makeMix(size))) {
        expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(2);
      }
    },
  );

  it('usually keeps neighbouring tracks further apart than that', () => {
    const wide = runs(makeMix(12)).filter(
      (songs) => closest(songs, neighbours) >= 3,
    );
    expect(wide.length).toBeGreaterThan(RUNS * 0.9);
  });

  it('never plays three tracks in album order', () => {
    for (const songs of runs(makeMix(3), 200)) {
      expect(['A1,A2,A3', 'A3,A2,A1']).not.toContain(ids(songs).join());
    }
  });

  it('treats the end of one disc and the start of the next as neighbours', () => {
    const track = (discNumber: number, trackNumber: number) => {
      const id = `${discNumber}-${trackNumber}`;
      return makeSong({ id, title: id, albumId: 'A', discNumber, trackNumber });
    };
    const mix = [track(1, 1), track(1, 2), track(2, 1), track(2, 2)];
    for (const songs of runs(mix, 200)) {
      const text = ids(songs).join();
      expect(text).not.toContain('1-2,2-1');
      expect(text).not.toContain('2-1,1-2');
    }
  });

  it('uses the album title when there is no album ID', () => {
    const mix = [...makeMix(4), ...makeMix(0, 4)].map(
      ({ albumId, ...song }) => ({ ...song, albumTitle: `Album ${albumId}` }),
    );
    for (const songs of runs(mix, 200)) {
      songs.slice(1).forEach((song, index) => {
        expect(song.albumTitle).not.toBe(songs[index]?.albumTitle);
      });
    }
  });

  describe('when only some songs have an album ID', () => {
    const titled = (songs: Song[], albumTitle: string, artist?: string) =>
      songs.map((song) => ({
        ...song,
        albumTitle,
        artist: artist ?? song.artist,
      }));
    /** Drops the ID from every third song, after noting its real album. */
    const withGaps = (songs: Song[]) => {
      const albums = new Map(songs.map(({ id, albumId }) => [id, albumId]));
      const mix = songs.map(({ albumId, ...song }, index) =>
        index % 3 === 1 ? song : { ...song, albumId },
      );
      const restore = (song: Song) => ({
        ...song,
        albumId: albums.get(song.id),
      });
      return runs(mix).map((order) => order.map(restore));
    };

    it('still keeps each album and its neighbouring tracks apart', () => {
      const mix = makeMix(12, 12, 12, 12, 12);
      const results = withGaps(
        mix.map((song, index) => ({
          ...song,
          // Releases don't always write a title the same way.
          albumTitle: `${index % 2 ? 'ALBUM' : 'Album'} ${song.albumId}`,
        })),
      );
      for (const songs of results) {
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(3);
        expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(6);
      }
    });

    it('uses the artist to tell apart albums that share a title', () => {
      const results = withGaps([
        ...titled(makeMix(6), 'Greatest Hits', 'One'),
        ...titled(makeMix(0, 6), 'Greatest Hits', 'Two'),
      ]);
      for (const songs of results) {
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(2);
      }
    });
  });

  it('breaks up an album that dominates the list as evenly as it can', () => {
    const mix = [...makeMix(12, 2), ...makeSingles(1)];
    for (const songs of runs(mix, 200)) {
      expect(songs).toHaveLength(15);
      const albumRuns = songs
        .map(({ albumId }) => (albumId === 'A' ? 'A' : '-'))
        .join('')
        .split('-');
      expect(albumRuns.map(({ length }) => length)).toEqual([3, 3, 3, 3]);
      expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(2);
    }
  });

  it('copes with empty and tiny lists', () => {
    const [song] = makeSingles(1);
    expect(shuffleSongs([], createRandom(1))).toEqual({
      songs: [],
      duplicates: [],
      albums: [],
    });
    expect(order(makeSingles(1), 1)).toEqual([song]);
    expect(order(makeMix(2), 1)).toHaveLength(2);
  });

  it('copes with songs that have missing data', () => {
    const mix = [
      ...makeSingles(3),
      ...makeMix(6).map((song, index) =>
        index % 2 ? song : { ...song, trackNumber: undefined },
      ),
      makeSong({ id: 'disc', title: 'Disc', albumId: 'A', discNumber: 2 }),
      makeSong({ id: 'track', title: 'Track', trackNumber: 1 }),
    ] as Song[];
    for (const songs of runs(mix, 200)) {
      expect(ids(songs).sort()).toEqual(ids(mix).sort());
    }
  });

  it.each([
    ['albums of 12', makeMix(...new Array<number>(84).fill(12))],
    ['one album', makeMix(1000)],
    ['singles', makeSingles(1000)],
    ['half one album', [...makeMix(500), ...makeSingles(500)]],
    ['pairs', makeMix(...new Array<number>(500).fill(2))],
  ])('shuffles 1,000 songs in under a second: %s', (_, mix) => {
    const start = performance.now();
    expect(order(mix, 1)).toHaveLength(mix.length);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe.each<ShuffleMethod>(['spread', 'random'])(
  'the %s method',
  (method) => {
    const shuffle = (songs: readonly Song[], seed: number) =>
      shuffleSongs(songs, createRandom(seed), method);

    it.each([
      ['no songs', []],
      ['one song', makeSingles(1)],
      ['one album', makeMix(12)],
      ['several albums by one artist', makeMix(5, 3, 1)],
      [
        'several artists',
        makeMix(4, 4).map((song, index) => ({
          ...song,
          artist: `Artist ${index % 3}`,
        })),
      ],
      ['songs with no album', makeSingles(8)],
    ])('keeps each song once and lists the repeats: %s', (_, songs) => {
      const copies = songs.map((song) => ({
        ...song,
        id: `${song.id} copy`,
        albumId: 'best-of',
      }));
      const input = [...songs, ...copies];
      for (let seed = 0; seed < 50; seed++) {
        const result = shuffle(input, seed);
        expect(ids(result.songs).sort()).toEqual(ids(songs).sort());
        expect(result.duplicates).toEqual(
          copies.map((song, index) => ({ song, duplicateOf: songs[index] })),
        );
      }
      expect(input).toEqual([...songs, ...copies]);
    });

    it('returns the albums, in the order given', () => {
      const mix = [...makeMix(3, 2), ...makeSingles(1)];
      expect(shuffle(mix, 1).albums.map(({ songs }) => ids(songs))).toEqual([
        ['A1', 'A2', 'A3'],
        ['B1', 'B2'],
        ['single0'],
      ]);
    });

    it('gives the same order for the same seed and another for each other', () => {
      const mix = makeMix(12, 12, 12, 12, 12);
      expect(shuffle(mix, 5)).toEqual(shuffle(mix, 5));
      const orders = new Set(
        Array.from({ length: RUNS }, (_, seed) =>
          ids(shuffle(mix, seed).songs).join(),
        ),
      );
      expect(orders.size).toBe(RUNS);
    });

    it('shuffles 1,000 songs in under a second', () => {
      const mix = makeMix(...new Array<number>(84).fill(12)).slice(0, 1000);
      const start = performance.now();
      expect(shuffle(mix, 1).songs).toHaveLength(1000);
      expect(performance.now() - start).toBeLessThan(1000);
    });
  },
);

it('spreads songs out unless told otherwise', () => {
  const mix = makeMix(5, 5, 5);
  for (let seed = 0; seed < 50; seed++) {
    expect(shuffleSongs(mix, createRandom(seed))).toEqual(
      shuffleSongs(mix, createRandom(seed), 'spread'),
    );
  }
});

describe('completely random', () => {
  const randomRuns = (songs: readonly Song[], count: number) =>
    Array.from(
      { length: count },
      (_, seed) => shuffleSongs(songs, createRandom(seed), 'random').songs,
    );

  it('puts each song in each place about equally often', () => {
    const mix = makeMix(3, 2);
    const counts = new Map<string, number>();
    for (const songs of randomRuns(mix, 10_000)) {
      songs.forEach(({ id }, place) => {
        const key = `${id} in place ${place}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      });
    }
    expect(counts.size).toBe(25);
    // 2,000 each, give or take 40 (one standard deviation).
    for (const count of counts.values())
      expect(Math.abs(count - 2000)).toBeLessThan(200);
  });

  it('gives every order about equally often, album side by side or not', () => {
    const counts = new Map<string, number>();
    for (const songs of randomRuns(makeMix(2, 2), 24_000)) {
      const key = ids(songs).join();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    // 1,000 each, give or take 31.
    for (const count of counts.values())
      expect(Math.abs(count - 1000)).toBeLessThan(155);
  });

  it('puts an album side by side as often as chance does', () => {
    // Two of the 10 songs are from one album: 9 of the 45 pairs of places touch.
    const mix = [...makeMix(2), ...makeSingles(8)];
    const touching = randomRuns(mix, 10_000).filter(
      (songs) => closest(songs, sameAlbum) === 1,
    );
    expect(Math.abs(touching.length - 2000)).toBeLessThan(200);
  });
});
