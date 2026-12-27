import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicServiceError } from '../errors.ts';
import { makeSong } from '../fake.ts';
import { createDemoMusicService } from './index.ts';
import albumSongs from './recorded/album-songs.json';
import artistAlbums from './recorded/artist-albums.json';
import playlistSongs from './recorded/playlist-songs.json';
import searchAlbums from './recorded/search-albums.json';
import searchArtists from './recorded/search-artists.json';
import searchNothing from './recorded/search-nothing.json';
import searchSongs from './recorded/search-songs.json';

// Stands in for the network, so no test can reach Apple.
const fetchMock = vi.fn<typeof fetch>();

const recordedSearches: Record<string, unknown> = {
  musicArtist: searchArtists,
  album: searchAlbums,
  song: searchSongs,
};

function replyWith(body: unknown) {
  fetchMock.mockImplementation(async () => Response.json(body));
}

function replyToSearches() {
  fetchMock.mockImplementation(async (input) => {
    const entity = new URL(String(input)).searchParams.get('entity') ?? '';
    return Response.json(recordedSearches[entity]);
  });
}

function requestedUrls() {
  return fetchMock.mock.calls.map(([input]) => new URL(String(input)));
}

/** Starts a call and lets the pause for typing go by. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  await vi.runAllTimersAsync();
  return promise;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('demo search', () => {
  it('finds artists, albums and songs', async () => {
    replyToSearches();
    const found = await settle(createDemoMusicService().search('radiohead'));

    expect(found.artists[0]).toEqual({ id: '657515', name: 'Radiohead' });
    expect(found.albums[0]).toEqual({
      id: expect.stringMatching(/^\d+$/),
      title: expect.any(String),
      artist: 'Radiohead',
      releaseYear: expect.any(Number),
      trackCount: expect.any(Number),
    });
    expect(found.songs[0]).toMatchObject({
      artist: 'Radiohead',
      albumId: expect.stringMatching(/^\d+$/),
      albumTitle: expect.any(String),
      discNumber: 1,
      trackNumber: expect.any(Number),
      durationMs: expect.any(Number),
    });
  });

  // Apple's terms allow it only beside a store badge, which we don't use.
  it("leaves out Apple's album art, though Apple sends it", async () => {
    expect(searchAlbums.results[0]).toHaveProperty('artworkUrl100');
    expect(searchSongs.results[0]).toHaveProperty('artworkUrl100');
    replyToSearches();
    const found = await settle(createDemoMusicService().search('radiohead'));

    for (const item of [...found.albums, ...found.songs]) {
      expect(item).not.toHaveProperty('artworkUrl');
    }
  });

  it('asks the UK store, without the media setting that breaks iPhones', async () => {
    replyToSearches();
    await settle(createDemoMusicService().search('simon & garfunkel'));

    for (const url of requestedUrls()) {
      expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search');
      expect(url.searchParams.get('term')).toBe('simon & garfunkel');
      expect(url.searchParams.get('country')).toBe('GB');
      expect(url.searchParams.has('media')).toBe(false);
    }
  });

  it('resolves with empty lists when nothing matches', async () => {
    replyWith(searchNothing);
    expect(await settle(createDemoMusicService().search('zzxxqqvv'))).toEqual({
      artists: [],
      albums: [],
      songs: [],
    });
  });

  it('does not ask Apple about a blank search', async () => {
    const found = await settle(createDemoMusicService().search('  '));
    expect(found).toEqual({ artists: [], albums: [], songs: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never sends a search that is replaced while typing', async () => {
    replyToSearches();
    const service = createDemoMusicService();
    const typing = new AbortController();
    const reason = new Error('newer search');

    const first = service.search('radio', { signal: typing.signal });
    const refused = expect(first).rejects.toBe(reason);
    await vi.advanceTimersByTimeAsync(100);
    typing.abort(reason);
    await refused;
    await settle(service.search('radiohead'));

    const terms = requestedUrls().map((url) => url.searchParams.get('term'));
    expect(new Set(terms)).toEqual(new Set(['radiohead']));
  });

  it('remembers results, ignoring case and outer spaces', async () => {
    replyToSearches();
    const service = createDemoMusicService();
    const first = await settle(service.search('radiohead'));
    const calls = fetchMock.mock.calls.length;

    expect(await settle(service.search(' Radiohead '))).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it('is not affected by a caller changing the results', async () => {
    replyToSearches();
    const service = createDemoMusicService();
    const first = await settle(service.search('radiohead'));
    const original = structuredClone(first);
    first.songs.length = 0;

    expect(await settle(service.search('radiohead'))).toEqual(original);
  });
});

describe('demo albums and artists', () => {
  it('lists every song on an album, with disc and track numbers', async () => {
    replyWith(albumSongs);
    const onProgress = vi.fn();
    const songs = await createDemoMusicService().getAlbumSongs('1581785974', {
      onProgress,
    });

    expect(songs).toHaveLength(34);
    for (const song of songs) {
      expect(song).toMatchObject({
        albumId: '1581785974',
        albumTitle: 'KID A MNESIA',
        discNumber: expect.any(Number),
        trackNumber: expect.any(Number),
      });
    }
    expect(new Set(songs.map((song) => song.discNumber))).toEqual(
      new Set([1, 2, 3]),
    );
    expect(onProgress).toHaveBeenLastCalledWith(34, 34);
    // Without this, Apple sends only the first 50.
    expect(requestedUrls()[0]?.searchParams.get('limit')).toBe('200');
  });

  it('puts songs in album order', async () => {
    const { results } = albumSongs;
    replyWith({ results: [...results].reverse() });
    const songs = await createDemoMusicService().getAlbumSongs('1581785974');
    const order = songs.map((song) => [song.discNumber, song.trackNumber]);
    expect(order[0]).toEqual([1, 1]);
    expect(order).toEqual(
      [...order].sort(
        ([d1 = 0, t1 = 0], [d2 = 0, t2 = 0]) => d1 - d2 || t1 - t2,
      ),
    );
  });

  it("lists an artist's albums", async () => {
    replyWith(artistAlbums);
    const albums = await createDemoMusicService().getArtistAlbums('657515');
    expect(albums).toHaveLength(artistAlbums.results.length - 1);
    expect(albums[0]).toMatchObject({ artist: 'Radiohead' });
  });

  it('rejects for an unknown album or artist', async () => {
    replyWith({ resultCount: 0, results: [] });
    const service = createDemoMusicService();
    const unknown = { failure: { kind: 'unknown' } };
    await expect(service.getAlbumSongs('1')).rejects.toMatchObject(unknown);
    await expect(service.getArtistAlbums('1')).rejects.toMatchObject(unknown);
  });
});

describe('demo playlists', () => {
  it('opens an example playlist in its own order', async () => {
    replyWith({ results: [...playlistSongs.results].reverse() });
    const service = createDemoMusicService();
    const playlists = await service.getLibraryPlaylists();
    expect(playlists.length).toBeGreaterThan(1);

    const quiet = playlists.find(({ name }) => name === 'Quiet Sunday');
    const { songs, unavailable } = await service.getPlaylistSongs(
      quiet?.id ?? '',
    );
    expect(songs.map(({ title }) => title)).toEqual([
      "Don't Know Why",
      'Seven Years',
      'Cold Cold Heart',
      "Feelin' the Same Way",
      'Come Away with Me',
      'Songbird',
      'Landslide',
    ]);
    expect(unavailable).toHaveLength(1);
  });

  it('lists songs Apple no longer has as unavailable', async () => {
    replyWith({ results: playlistSongs.results.slice(1) });
    const service = createDemoMusicService();
    const quiet = (await service.getLibraryPlaylists()).find(
      ({ name }) => name === 'Quiet Sunday',
    );
    const { unavailable } = await service.getPlaylistSongs(quiet?.id ?? '');
    expect(unavailable).toContainEqual({
      title: "Don't Know Why",
      artist: 'Norah Jones',
    });
  });

  it('rejects for an unknown playlist', async () => {
    await expect(
      createDemoMusicService().getPlaylistSongs('nope'),
    ).rejects.toMatchObject({ failure: { kind: 'unknown' } });
  });

  it('only simulates saving, as a new playlist each time', async () => {
    const service = createDemoMusicService();
    const mix = { name: 'Mix', songs: [makeSong()] };
    const first = await settle(service.createPlaylist(mix));
    const second = await settle(service.createPlaylist(mix));
    expect(first).toMatchObject({ name: 'Mix', simulated: true });
    expect(second.id).not.toBe(first.id);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('demo failures', () => {
  const failureOf = async (promise: Promise<unknown>) => {
    const error = await promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MusicServiceError);
    return (error as MusicServiceError).failure;
  };

  it('says when it is offline', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(
      await failureOf(createDemoMusicService().getAlbumSongs('1')),
    ).toEqual({ kind: 'offline' });
  });

  // Apple's 429 has no CORS header, so the browser hides it and fetch rejects
  // just as it does offline.
  it('says when it is rate limited, though the browser hides the reply', async () => {
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.mode === 'no-cors') return new Response();
      throw new TypeError('Failed to fetch');
    });
    const service = createDemoMusicService();
    expect(await failureOf(settle(service.search('radiohead')))).toEqual({
      kind: 'rate-limited',
    });
    // Three searches were refused. Checking why must not cost three more.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('reads a rate limit reply it is allowed to see', async () => {
    fetchMock.mockResolvedValue(
      new Response('', { status: 429, headers: { 'Retry-After': '25' } }),
    );
    expect(
      await failureOf(createDemoMusicService().getAlbumSongs('1')),
    ).toEqual({ kind: 'rate-limited', retryAfterSeconds: 25 });
  });

  // Once over the limit, Apple mixes these in with its 429s.
  it('treats a refusal with no reason as rate limited', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    expect(
      await failureOf(createDemoMusicService().getAlbumSongs('1')),
    ).toEqual({ kind: 'rate-limited' });
  });

  it.each([
    ['an error page', () => new Response('', { status: 500 })],
    ['something that is not JSON', () => new Response('<html>')],
    ['JSON of the wrong shape', () => Response.json({ results: 'none' })],
  ])('rejects as unknown for %s', async (_name, reply) => {
    fetchMock.mockImplementation(async () => reply());
    expect(
      await failureOf(createDemoMusicService().getAlbumSongs('1')),
    ).toEqual({ kind: 'unknown' });
  });

  it('tries again after a failure instead of remembering it', async () => {
    const service = createDemoMusicService();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await failureOf(service.getAlbumSongs('1581785974'));
    replyWith(albumSongs);
    expect(await service.getAlbumSongs('1581785974')).toHaveLength(34);
  });

  it('rejects with the reason when aborted mid-request', async () => {
    const controller = new AbortController();
    const reason = new Error('left the screen');
    fetchMock.mockImplementation(async () => {
      controller.abort(reason);
      throw reason;
    });
    await expect(
      createDemoMusicService().getAlbumSongs('1', {
        signal: controller.signal,
      }),
    ).rejects.toBe(reason);
  });
});

it('is always signed in', async () => {
  const service = createDemoMusicService();
  await service.signIn();
  await service.signOut();
  expect(service.getSignInState()).toBe('signed-in');
});
