import { describe, expect, it } from 'vitest';
import { makeSong } from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createRandom } from './random.ts';
import { type ShuffleMethod, shuffleSongs } from './shuffle.ts';

// Tests that do a lot of these have a longer timeout, as GitHub can be slow.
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

/** One artist per list given, with an album of each size in it. */
function makeArtists(...artists: number[][]): Song[] {
  const names = artists.flatMap((sizes, index) =>
    sizes.flatMap((size) => new Array<string>(size).fill(`Artist ${index}`)),
  );
  return makeMix(...artists.flat()).map((song, index) => ({
    ...song,
    artist: names[index] ?? '',
  }));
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

const sameArtist = (a: Song, b: Song) => a.artist === b.artist;

/** How many songs follow one by the same artist. */
const countArtistRepeats = (songs: readonly Song[]) =>
  songs.filter((song, index) => song.artist === songs[index - 1]?.artist)
    .length;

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

  it.each([[[2, 1]], [[3, 2]], [[3, 1, 1]]])(
    'never puts an album side by side, whoever its songs are by: %j',
    (sizes) => {
      const mix = makeMix(...sizes);
      // Every way of giving the songs three artists.
      for (let way = 0; way < 3 ** mix.length; way++) {
        const songs = mix.map((song, index) => ({
          ...song,
          artist: `Artist ${Math.floor(way / 3 ** index) % 3}`,
        }));
        for (const result of runs(songs, 4))
          expect(closest(result, sameAlbum)).toBeGreaterThanOrEqual(2);
      }
    },
  );

  describe('with 6 artists who each have 2 albums of 10 songs', () => {
    const mix = makeArtists(...new Array<number[]>(6).fill([10, 10]));
    const results = runs(mix);

    it('never puts an artist side by side', () => {
      const gaps = results.map((songs) => closest(songs, sameArtist));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2);
    });

    it('keeps albums and neighbouring tracks as far apart as ever', () => {
      for (const songs of results) {
        // Three fifths of the 12 places between them if perfectly even.
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(8);
        expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(16);
      }
    });

    it('can start with any song', () => {
      expect(new Set(results.map(([first]) => first?.id)).size).toBe(120);
    });

    it('does not rotate through the artists', () => {
      for (const songs of results) {
        const repeats = songs.filter(
          (song, index) => song.artist === songs[index - 6]?.artist,
        );
        // A fixed rotation of 6 artists would repeat 114 times.
        expect(repeats.length).toBeLessThan(60);
      }
    });
  });

  it('keeps artists apart in a long list with several albums by some', () => {
    const mix = makeArtists(
      [12, 12, 11, 10],
      [12, 11, 10],
      [12, 10, 12],
      ...new Array<number[]>(6).fill([12]),
      ...new Array<number[]>(5).fill([1]),
    );
    expect(mix).toHaveLength(189);
    let repeats = 0;
    for (const songs of runs(mix)) {
      const threeInARow = songs.some(
        ({ artist }, index) =>
          artist === songs[index - 1]?.artist &&
          artist === songs[index - 2]?.artist,
      );
      expect(threeInARow).toBe(false);
      repeats += countArtistRepeats(songs);
    }
    expect(repeats / RUNS).toBeLessThan(2);
  });

  describe('when one artist has more than half the songs', () => {
    const results = runs(makeArtists([10, 10, 8], [6], [6]));

    it('repeats them as little as possible, and keeps albums apart', () => {
      for (const songs of results) {
        // 28 songs with 12 others to go between them.
        expect(countArtistRepeats(songs)).toBe(15);
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(2);
      }
    });

    it('spreads the other artists through the whole list', () => {
      const inSecondHalf = results.map(
        (songs) =>
          songs.slice(20).filter(({ artist }) => artist !== 'Artist 0').length,
      );
      const mean = inSecondHalf.reduce((sum, count) => sum + count, 0) / RUNS;
      expect(mean).toBeGreaterThan(5);
      expect(mean).toBeLessThan(7);
    });
  });

  it('keeps album gaps when avoiding an artist would shrink them', () => {
    const mix = makeArtists([19, 19], [6, 6, 7, 22]);
    const sizes = new Map([
      ['A', 19],
      ['B', 19],
      ['C', 6],
      ['D', 6],
      ['E', 7],
      ['F', 22],
    ]);
    for (const songs of runs(mix)) {
      for (const [albumId, size] of sizes) {
        const album = songs.filter((song) => song.albumId === albumId);
        const places = album.map((song) => songs.indexOf(song));
        const gaps = places
          .slice(1)
          .map((place, i) => place - (places[i] ?? 0));
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(
          Math.ceil((songs.length * 3) / (size * 5)),
        );
      }
    }
  }, 20_000);

  it('keeps artists apart when one has two of the bigger albums', () => {
    let repeats = 0;
    for (const songs of runs(makeArtists([15, 11], [16], [12], [3])))
      repeats += countArtistRepeats(songs);
    expect(repeats / RUNS).toBeLessThan(0.1);
  }, 20_000);

  it('finds an order with few repeats for two artists with uneven albums', () => {
    let repeats = 0;
    for (const songs of runs(makeArtists([10, 9, 4], [12, 14]))) {
      repeats += countArtistRepeats(songs);
      // Three fifths of the places between the biggest album's songs.
      expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(3);
      expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(6);
    }
    // The best possible is 4 or fewer.
    expect(repeats / RUNS).toBeLessThan(7);
  }, 20_000);

  it('ignores case and accents in artist names', () => {
    const names = ['Beyoncé', 'BEYONCE', 'Other', 'Another'];
    const mix = makeMix(5, 5, 5, 5).map((song, index) => ({
      ...song,
      artist: names[Math.floor(index / 5)] ?? '',
    }));
    for (const songs of runs(mix)) {
      const renamed = songs.map((song) =>
        song.artist === 'BEYONCE' ? { ...song, artist: 'Beyoncé' } : song,
      );
      expect(countArtistRepeats(renamed)).toBe(0);
    }
  });

  describe('with a compilation', () => {
    const compilation = (size: number, artists: number) =>
      makeMix(size).map((song, index) => ({
        ...song,
        artist: `Artist ${index % artists}`,
      }));

    it('keeps its artists apart from their own albums', () => {
      const mix = [
        ...compilation(12, 4),
        ...makeArtists([], [], [], [], [0, 12], [12]),
        ...makeMix(0, 0, 0, 12).map((song) => ({
          ...song,
          artist: 'Artist 0',
        })),
      ];
      expect(mix).toHaveLength(48);
      for (const songs of runs(mix)) {
        expect(countArtistRepeats(songs)).toBe(0);
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(3);
      }
    });

    it('keeps artists apart across several by the same artists', () => {
      const mix = makeMix(10, 10, 10).map((song, index) => ({
        ...song,
        artist: `Artist ${index % 2}`,
      }));
      for (const songs of runs(mix)) {
        expect(countArtistRepeats(songs)).toBe(0);
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(2);
        expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(4);
      }
    });

    it('rarely repeats an artist when two share every artist', () => {
      const mix = makeMix(12, 12).map((song, index) => ({
        ...song,
        artist: `Artist ${index % 3}`,
      }));
      let repeats = 0;
      for (const songs of runs(mix)) {
        repeats += countArtistRepeats(songs);
        expect(closest(songs, sameAlbum)).toBeGreaterThanOrEqual(2);
        expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(4);
      }
      expect(repeats / RUNS).toBeLessThan(0.1);
    });

    it('keeps artists apart within it when it is the only album', () => {
      const mix = compilation(20, 7);
      for (const songs of runs(mix)) {
        expect(countArtistRepeats(songs)).toBe(0);
        expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(2);
      }
    });
  });

  it('keeps artists apart when a compilation is most of the list', () => {
    const track = (song: Song, index: number) => ({
      ...song,
      artist: `Artist ${index % 10}`,
    });
    const mix = [...makeMix(20).map(track), ...makeSingles(5).map(track)];
    for (const songs of runs(mix)) {
      expect(countArtistRepeats(songs)).toBe(0);
      expect(closest(songs, neighbours)).toBeGreaterThanOrEqual(2);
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
      off: [],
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
    [
      'a big compilation and singles by its artists',
      [...makeMix(600), ...makeSingles(400)].map((song, index) => ({
        ...song,
        artist: `Artist ${index % 7}`,
      })),
    ],
    [
      'half a compilation, half singles by one of its artists',
      [...makeMix(500), ...makeSingles(500)].map((song, index) => ({
        ...song,
        artist: `Artist ${index < 500 ? index % 2 : 0}`,
      })),
    ],
    ['many artists', makeArtists(...new Array<number[]>(1000).fill([1]))],
    [
      'half the singles by one artist',
      makeArtists(
        new Array<number>(500).fill(1),
        ...new Array<number[]>(500).fill([1]),
      ),
    ],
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
