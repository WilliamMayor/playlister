import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRandom } from '../../shuffle/random.ts';
import { makeSong } from '../fake.ts';
import type { RequestOptions } from '../service.ts';
import type { Song } from '../types.ts';
import {
  connectionLost,
  createFakeMusicKit,
  type FakeMusicKit,
  type FakeRequest,
  httpError,
  makeToken,
} from './fakeMusicKit.ts';
import { createAppleMusicService } from './index.ts';
import { loadMusicKit } from './musicKit.ts';

vi.mock('./musicKit.ts');

/** An invented catalogue. Artists' IDs are made from their names. */
interface Catalogue {
  /** Artists listed as similar, closest first. */
  similar: Record<string, string[]>;
  /** The artists credited on each of her songs, by song ID. */
  credits: Record<string, string[]>;
  /** Changes an artist's usual ten popular songs. */
  popular: Record<string, object[]>;
}

let catalogue: Catalogue;
let kit: FakeMusicKit;

const artistItem = (name: string) => ({
  id: `id of ${name}`,
  type: 'artists',
  attributes: { name },
});

function popularSong(artist: string, index: number, attributes: object = {}) {
  const id = `${artist} ${index}`;
  return {
    id,
    type: 'songs',
    attributes: {
      name: `Song ${id}`,
      artistName: artist,
      playParams: { id },
      ...attributes,
    },
  };
}

const tenSongs = (artist: string) =>
  Array.from({ length: 10 }, (_, index) => popularSong(artist, index + 1));

const idsOf = ({ params }: FakeRequest) => String(params.ids).split(',');

function stageOf({ path, params }: FakeRequest) {
  if (path.endsWith('/songs')) return 'credits';
  return params.views === 'top-songs' ? 'popular' : 'similar';
}

function reply(request: FakeRequest) {
  const stage = stageOf(request);
  if (stage === 'credits') {
    return {
      data: idsOf(request).flatMap((id) => {
        const names = catalogue.credits[id];
        if (!names) return [];
        const artists = { data: names.map(artistItem) };
        return [{ id, type: 'songs', relationships: { artists } }];
      }),
    };
  }
  return {
    data: idsOf(request).map((id) => {
      const name = id.replace('id of ', '');
      const views =
        stage === 'popular'
          ? { 'top-songs': { data: catalogue.popular[name] ?? tenSongs(name) } }
          : {
              'similar-artists': {
                data: (catalogue.similar[name] ?? []).map(artistItem),
              },
            };
      return { ...artistItem(name), views };
    }),
  };
}

/** One of her songs by each artist, which Apple knows. */
function hers(...artists: string[]): Song[] {
  return artists.map((artist, index) => {
    const id = String(index + 1);
    catalogue.credits[id] = [artist];
    return makeSong({ id, title: `Hers ${id}`, artist });
  });
}

/** Each lists the other, in the places given. */
function areAlike(a: string, b: string, placeForA = 1, placeForB = placeForA) {
  const put = (from: string, to: string, place: number) => {
    catalogue.similar[from] ??= [];
    const list = catalogue.similar[from];
    while (list.length < place) list.push(`${from} filler ${list.length + 1}`);
    list[place - 1] = to;
  };
  put(a, b, placeForA);
  put(b, a, placeForB);
}

function find(
  songs: Song[],
  max = 50,
  { seed = 1, ...options }: RequestOptions & { seed?: number } = {},
) {
  const token = makeToken({ exp: Date.now() / 1000 + 3600 });
  const service = createAppleMusicService(token);
  return service.getRelatedSongs(songs, max, createRandom(seed), options);
}

const artistsOf = (songs: Song[]) => songs.map(({ artist }) => artist);

beforeEach(() => {
  catalogue = { similar: {}, credits: {}, popular: {} };
  kit = createFakeMusicKit();
  kit.respond = reply;
  vi.mocked(loadMusicKit).mockReset();
  vi.mocked(loadMusicKit).mockImplementation(async () => kit.instance);
});

describe('good matches', () => {
  it('finds a popular song by an artist like one of hers', async () => {
    const songs = hers('Mine');
    areAlike('Mine', 'New');
    const [song, ...others] = await find(songs);
    expect(others).toEqual([]);
    expect(song).toMatchObject({ artist: 'New' });
    expect(song?.id).toMatch(/^New [1-5]$/);
  });

  it('leaves out an artist whose own list has none of hers', async () => {
    const songs = hers('Mine', 'Also Mine');
    catalogue.similar.Mine = ['Famous'];
    catalogue.similar['Also Mine'] = ['Famous'];
    expect(await find(songs)).toEqual([]);
  });

  it('wants an artist like only one of hers to be near the top of both lists', async () => {
    const songs = hers('Mine');
    areAlike('Mine', 'Close', 10);
    areAlike('Mine', 'Far for her', 11, 1);
    areAlike('Mine', 'Far for them', 2, 11);
    expect(artistsOf(await find(songs))).toEqual(['Close']);
  });

  it('accepts a more distant artist who is like several of hers', async () => {
    const songs = hers('Mine', 'Also Mine');
    areAlike('Mine', 'New', 15);
    catalogue.similar['Also Mine'] = ['New'];
    expect(artistsOf(await find(songs))).toEqual(['New']);
  });

  it('puts the best first', async () => {
    const songs = hers('Mine', 'Also Mine');
    areAlike('Mine', 'Third', 8);
    areAlike('Mine', 'Second', 2);
    areAlike('Mine', 'First', 1);
    areAlike('Also Mine', 'First', 1);
    for (const seed of [1, 2, 3]) {
      expect(artistsOf(await find(songs, 50, { seed }))).toEqual([
        'First',
        'Second',
        'Third',
      ]);
    }
  });

  it('counts likeness to an artist she has many songs by for more', async () => {
    const songs = hers('Once', 'Often', 'Often', 'Often');
    areAlike('Once', 'Akin to 1', 1);
    areAlike('Often', 'Akin to 2', 2);
    expect(artistsOf(await find(songs))).toEqual(['Akin to 2', 'Akin to 1']);
  });

  it("starts from a song's main artist, not its guests", async () => {
    const songs = hers('Mine');
    catalogue.credits['1'] = ['Mine', 'Guest'];
    areAlike('Guest', 'Akin to 3');
    areAlike('Mine', 'Guest', 2);
    expect(await find(songs)).toEqual([]);
  });
});

describe('what is left out', () => {
  it('leaves out her artists, however they are credited', async () => {
    const songs = hers('Mine', 'Bob & The Others', 'Ann, Cat & Dee');
    for (const [index, name] of [
      'Bob',
      'Cat',
      'Mine Quartet',
      'MINÉ',
      'Also Mine',
      'Minefield',
    ].entries()) {
      areAlike('Mine', name, index + 1, 1);
    }
    expect(artistsOf(await find(songs))).toEqual(['Minefield']);
  });

  it("uses an artist's songs only if they are playable and theirs alone", async () => {
    const songs = hers('Mine');
    areAlike('Mine', 'New');
    catalogue.popular.New = [
      popularSong('New', 1, { playParams: undefined }),
      popularSong('New', 2, { artistName: 'Someone Else' }),
      popularSong('New', 3, { artistName: 'New & Mine' }),
      popularSong('New', 4, { name: 'Together (feat. Mine)' }),
      popularSong('New', 5, { name: 'Together [with Mine]' }),
      popularSong('New', 6),
    ];
    for (const seed of [1, 2, 3, 4]) {
      const found = await find(songs, 50, { seed });
      expect(found.map(({ id }) => id)).toEqual(['New 6']);
    }
  });

  it('leaves out another copy of a song she has', async () => {
    const [song = makeSong()] = hers('Mine');
    areAlike('Mine', 'New');
    catalogue.popular.New = [popularSong('New', 1, { isrc: 'GBAAA0000001' })];
    expect(await find([{ ...song, isrc: 'GB-AAA-00-00001' }])).toEqual([]);
    expect(await find([song])).toHaveLength(1);
  });

  it('uses each new artist once, however they are credited', async () => {
    const songs = hers('Mine', 'Also Mine');
    areAlike('Mine', 'New', 1);
    areAlike('Also Mine', 'New', 1);
    areAlike('Mine', 'New & The Band', 2);
    expect(await find(songs)).toHaveLength(1);
  });

  it('looks past an artist with no songs to use', async () => {
    const songs = hers('Mine');
    areAlike('Mine', 'Silent', 1);
    areAlike('Mine', 'New', 2);
    catalogue.popular.Silent = [];
    expect(artistsOf(await find(songs, 1))).toEqual(['New']);
  });
});

describe('choosing', () => {
  function manyMatches() {
    const songs = hers('One', 'Two', 'Three', 'Four');
    for (const [index, { artist }] of songs.entries()) {
      for (let place = 1; place <= 10; place++) {
        areAlike(artist, `New ${index}-${place}`, place);
      }
    }
    return songs;
  }

  it('repeats itself for the same seed, and not for another', async () => {
    const songs = manyMatches();
    const first = await find(songs, 8, { seed: 1 });
    expect(first).toHaveLength(8);
    expect(await find(songs, 8, { seed: 1 })).toEqual(first);
    const other = await find(songs, 8, { seed: 2 });
    expect(new Set(artistsOf(other))).not.toEqual(new Set(artistsOf(first)));
  });

  it('draws from across her artists', async () => {
    const songs = manyMatches();
    for (const seed of [1, 2, 3]) {
      const found = await find(songs, 8, { seed });
      const sources = found.map(({ artist }) => artist.slice(0, 5)).sort();
      expect(sources).toEqual(
        ['New 0', 'New 1', 'New 2', 'New 3'].flatMap((name) => [name, name]),
      );
    }
  });

  it('asks for nothing when there is nothing to find', async () => {
    expect(await find(hers('Mine'), 0)).toEqual([]);
    expect(await find([])).toEqual([]);
    expect(await find([makeSong({ id: 'i.uploaded' })])).toEqual([]);
    expect(kit.requests).toEqual([]);
  });

  it("skips songs that Apple's catalogue doesn't have", async () => {
    const songs = [
      makeSong({ id: 'i.uploaded', artist: 'Uploaded' }),
      makeSong({ id: '999', artist: 'Gone' }),
      ...hers('Mine'),
    ];
    areAlike('Mine', 'New');
    expect(artistsOf(await find(songs))).toEqual(['New']);
    expect(await find(songs.slice(0, 2))).toEqual([]);
  });
});

describe('requests', () => {
  /** More artists and matches than can all be looked at. */
  function hugeMix(artistCount: number) {
    const artists = Array.from({ length: artistCount }, (_, i) => `Mine${i}`);
    const songs = hers(...artists);
    for (const artist of artists) {
      for (let place = 1; place <= 10; place++) {
        areAlike(artist, `New${artist}-${place}`, place);
      }
    }
    return songs;
  }

  it.each([209, 1000])('makes at most 10 for %i songs', async (count) => {
    const found = await find(hugeMix(count), 104);
    expect(found.length).toBeGreaterThan(90);
    expect(kit.requests.length).toBeLessThanOrEqual(10);
    for (const request of kit.requests) {
      const most = { credits: 300, similar: 50, popular: 25 }[stageOf(request)];
      expect(idsOf(request).length).toBeLessThanOrEqual(most);
    }
  });

  it('samples a huge mix so that a few big artists do not fill it', async () => {
    const songs = hers(...Array(400).fill('Big'), 'Small');
    areAlike('Small', 'New');
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      expect(artistsOf(await find(songs, 50, { seed }))).toEqual(['New']);
    }
  });

  it('returns what it found when some requests fail', async () => {
    const songs = hugeMix(100);
    let refused = 0;
    kit.respond = (request) => {
      if (stageOf(request) !== 'credits' && refused++ % 2) throw httpError(500);
      return reply(request);
    };
    const found = await find(songs, 60);
    expect(found.length).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(3);
  });

  it.each(['credits', 'similar', 'popular'] as const)(
    'rejects when every request for %s fails',
    async (stage) => {
      const songs = hers('Mine');
      areAlike('Mine', 'New');
      const failWith = (error: unknown) => {
        kit.respond = (request) => {
          if (stageOf(request) === stage) throw error;
          return reply(request);
        };
      };
      failWith(httpError(429));
      await expect(find(songs)).rejects.toMatchObject({
        name: 'MusicServiceError',
        failure: { kind: 'rate-limited' },
      });
      failWith(connectionLost());
      await expect(find(songs)).rejects.toMatchObject({
        failure: { kind: 'offline' },
      });
    },
  );

  it('rejects when a reply makes no sense', async () => {
    kit.respond = () => undefined;
    await expect(find(hers('Mine'))).rejects.toMatchObject({
      failure: { kind: 'unknown' },
    });
  });

  it.each(['credits', 'similar', 'popular'] as const)(
    'stops when told to, during the request for %s',
    async (stage) => {
      const songs = hers('Mine');
      areAlike('Mine', 'New');
      const controller = new AbortController();
      kit.respond = (request) => {
        if (stageOf(request) === stage) controller.abort('stop');
        return reply(request);
      };
      const finding = find(songs, 50, { signal: controller.signal });
      await expect(finding).rejects.toBe('stop');
      expect(stageOf(kit.requests.at(-1) as FakeRequest)).toBe(stage);
    },
  );
});
