import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSong } from '../fake.ts';
import {
  connectionLost,
  createFakeMusicKit,
  type FakeMusicKit,
  type FakeRequest,
  httpError,
  makeToken,
} from './fakeMusicKit.ts';
import {
  albumTracksResponse,
  createdPlaylistResponse,
  libraryPlaylistsResponse,
  libraryTrack,
  searchResponse,
} from './fixtures.ts';
import { createAppleMusicService } from './index.ts';
import { loadMusicKit } from './musicKit.ts';

vi.mock('./musicKit.ts');

const token = (exp: number) => makeToken({ exp });
const validToken = token(Date.now() / 1000 + 3600);

let kit: FakeMusicKit;

/** A service whose first check of the sign-in has finished. */
async function setUp({ signedIn = true, developerToken = validToken } = {}) {
  kit = createFakeMusicKit({ signedIn });
  vi.mocked(loadMusicKit).mockImplementation(async () => kit.instance);
  const service = createAppleMusicService(developerToken);
  await vi.waitFor(() => expect(service.getSignInState()).not.toBe('checking'));
  return service;
}

const failure = (kind: string) => ({ failure: { kind } });
const throws = (error: unknown) => () => {
  throw error;
};

beforeEach(() => vi.mocked(loadMusicKit).mockReset());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('signing in', () => {
  it('checks for an earlier sign-in when it starts', async () => {
    kit = createFakeMusicKit();
    vi.mocked(loadMusicKit).mockResolvedValue(kit.instance);
    const service = createAppleMusicService(validToken);
    const listener = vi.fn();
    service.onSignInStateChange(listener);

    expect(service.mode).toBe('apple');
    expect(service.getSignInState()).toBe('checking');
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    expect(service.getSignInState()).toBe('signed-in');
  });

  it('signs in and out, telling listeners until they stop', async () => {
    const service = await setUp({ signedIn: false });
    kit.respond = () => libraryPlaylistsResponse;
    const listener = vi.fn();
    const stop = service.onSignInStateChange(listener);
    expect(service.getSignInState()).toBe('signed-out');

    await service.signIn();
    expect(service.getSignInState()).toBe('signed-in');
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    await service.signOut();
    expect(service.getSignInState()).toBe('signed-out');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('opens the window during the click, or browsers block it', async () => {
    const service = await setUp({ signedIn: false });
    kit.respond = () => libraryPlaylistsResponse;
    const signingIn = service.signIn();
    expect(kit.instance.authorize).toHaveBeenCalled();
    await signingIn;
  });

  it.each(['close', 'decline'] as const)(
    'reports a cancelled sign-in (%s)',
    async (signInWindow) => {
      const service = await setUp({ signedIn: false });
      kit.signInWindow = signInWindow;
      await expect(service.signIn()).rejects.toMatchObject(
        failure('sign-in-cancelled'),
      );
      expect(service.getSignInState()).toBe('signed-out');
    },
  );

  it('treats resolving without a sign-in as cancelled, as documented', async () => {
    const service = await setUp({ signedIn: false });
    vi.mocked(kit.instance.authorize).mockResolvedValue(undefined);
    await expect(service.signIn()).rejects.toMatchObject(
      failure('sign-in-cancelled'),
    );
  });

  it('reports no subscription when Apple says the service is unavailable', async () => {
    const service = await setUp({ signedIn: false });
    kit.signInWindow = 'unavailable';
    await expect(service.signIn()).rejects.toMatchObject(
      failure('no-subscription'),
    );
  });

  it.each([401, 403])(
    'reports no subscription when a new sign-in is refused her library (%i)',
    async (status) => {
      const service = await setUp({ signedIn: false });
      const listener = vi.fn();
      service.onSignInStateChange(listener);
      kit.respond = ({ path }) => {
        if (path.startsWith('/v1/me/')) throw httpError(status);
        return { data: [] };
      };
      await expect(service.signIn()).rejects.toMatchObject(
        failure('no-subscription'),
      );
      expect(service.getSignInState()).toBe('signed-out');
      expect(listener).not.toHaveBeenCalled();
    },
  );

  it('stays signed in when the subscription check fails for another reason', async () => {
    const service = await setUp({ signedIn: false });
    kit.respond = throws(httpError(500));
    await service.signIn();
    expect(service.getSignInState()).toBe('signed-in');
  });

  it("tells apart the reasons MusicKit can't finish signing in", async () => {
    const service = await setUp({ signedIn: false });
    kit.afterSignIn = connectionLost();
    await expect(service.signIn()).rejects.toMatchObject(failure('offline'));

    // MusicKit rejects with only this text, whatever status Apple returned.
    kit.afterSignIn = 'Storefront Country Code error.';
    // So with a working token there is no telling, and no blaming her account.
    kit.respond = () => ({ data: [] });
    await expect(service.signIn()).rejects.toMatchObject(failure('unknown'));
    kit.respond = throws(httpError(401));
    await expect(service.signIn()).rejects.toMatchObject(
      failure('token-expired'),
    );
    kit.respond = throws(httpError(500));
    await expect(service.signIn()).rejects.toMatchObject(failure('unknown'));
  });

  it('blames the connection, not her, if the window closes while offline', async () => {
    const service = await setUp({ signedIn: false });
    vi.stubGlobal('navigator', { onLine: false });
    kit.signInWindow = 'close';
    await expect(service.signIn()).rejects.toMatchObject(failure('offline'));

    // Declining takes a working connection, whatever the browser says.
    kit.signInWindow = 'decline';
    await expect(service.signIn()).rejects.toMatchObject(
      failure('sign-in-cancelled'),
    );
  });

  it("can be tried again while an earlier attempt hangs, as MusicKit's does when its window is blocked", async () => {
    const service = await setUp({ signedIn: false });
    kit.respond = () => libraryPlaylistsResponse;
    vi.mocked(kit.instance.authorize).mockReturnValueOnce(
      new Promise(() => {}),
    );
    void service.signIn();
    await service.signIn();
    expect(service.getSignInState()).toBe('signed-in');
  });

  it('finishes checking even if the window is blocked on an early click', async () => {
    kit = createFakeMusicKit({ signedIn: false });
    vi.mocked(loadMusicKit).mockResolvedValue(kit.instance);
    vi.mocked(kit.instance.authorize).mockReturnValue(new Promise(() => {}));
    const service = createAppleMusicService(validToken);
    void service.signIn();
    await vi.waitFor(() => expect(kit.instance.authorize).toHaveBeenCalled());
    expect(service.getSignInState()).toBe('signed-out');
  });

  it('asks her to sign in again when a stored sign-in has expired', async () => {
    const service = await setUp();
    kit.respond = ({ path }) => {
      if (path.startsWith('/v1/me/')) throw httpError(403);
      return { data: [] };
    };
    await expect(service.signIn()).rejects.toMatchObject(failure('signed-out'));
    expect(service.getSignInState()).toBe('signed-out');

    kit.respond = () => libraryPlaylistsResponse;
    await service.signIn();
    expect(service.getSignInState()).toBe('signed-in');
  });
});

describe('failures', () => {
  it('reports an expired token without asking Apple', async () => {
    const service = await setUp({ developerToken: token(1) });
    expect(service.getSignInState()).toBe('signed-out');
    await expect(service.signIn()).rejects.toMatchObject(
      failure('token-expired'),
    );
    await expect(service.search('x')).rejects.toMatchObject(
      failure('token-expired'),
    );
    expect(loadMusicKit).not.toHaveBeenCalled();
  });

  it('notices the token expiring while the page is open', async () => {
    const service = await setUp();
    vi.useFakeTimers({ now: Date.now() + 7_200_000 });
    await expect(service.search('x')).rejects.toMatchObject(
      failure('token-expired'),
    );
  });

  it('retries loading MusicKit after being offline', async () => {
    kit = createFakeMusicKit();
    kit.respond = () => searchResponse;
    vi.mocked(loadMusicKit)
      .mockRejectedValueOnce(connectionLost())
      .mockResolvedValue(kit.instance);
    const service = createAppleMusicService(validToken);
    await vi.waitFor(() => expect(service.getSignInState()).toBe('signed-out'));
    await service.search('beach bunny');
    expect(service.getSignInState()).toBe('signed-in');
  });

  it('reports being offline', async () => {
    const service = await setUp();
    kit.respond = throws(connectionLost());
    await expect(service.search('x')).rejects.toMatchObject(failure('offline'));
  });

  it('reports rate limiting, with the wait if Apple gives one', async () => {
    const service = await setUp();
    kit.respond = throws(httpError(429));
    await expect(service.search('x')).rejects.toMatchObject(
      failure('rate-limited'),
    );
    kit.respond = throws(httpError(429, { 'Retry-After': '7' }));
    await expect(service.search('x')).rejects.toMatchObject({
      failure: { kind: 'rate-limited', retryAfterSeconds: 7 },
    });
  });

  it('reports a token Apple refuses', async () => {
    const service = await setUp();
    kit.respond = throws(httpError(401));
    await expect(service.search('x')).rejects.toMatchObject(
      failure('token-expired'),
    );
    await expect(service.getLibraryPlaylists()).rejects.toMatchObject(
      failure('token-expired'),
    );
  });

  it('reports a lapsed subscription when only her own data is refused', async () => {
    const service = await setUp();
    kit.respond = ({ path }) => {
      if (path.startsWith('/v1/me/')) throw httpError(401);
      return { data: [] };
    };
    await expect(service.getLibraryPlaylists()).rejects.toMatchObject(
      failure('no-subscription'),
    );
  });

  it('clears an expired sign-in, so that signing in again works', async () => {
    const service = await setUp();
    const listener = vi.fn();
    service.onSignInStateChange(listener);
    kit.respond = throws(httpError(403));

    // Two at once: the second is refused after the first has signed her out.
    const calls = [service.getLibraryPlaylists(), service.search('x')];
    for (const { reason } of (await Promise.allSettled(calls)) as {
      reason?: unknown;
    }[]) {
      expect(reason).toMatchObject(failure('signed-out'));
    }
    expect(service.getSignInState()).toBe('signed-out');
    expect(listener).toHaveBeenCalledTimes(1);

    kit.respond = () => libraryPlaylistsResponse;
    await service.signIn();
    expect(kit.instance.isAuthorized).toBe(true);
  });

  it('needs a sign-in for her library but not for searching', async () => {
    const service = await setUp({ signedIn: false });
    kit.respond = () => searchResponse;
    await service.search('beach bunny');
    expect(kit.requests).toHaveLength(1);

    for (const call of [
      service.getLibraryPlaylists(),
      service.getPlaylistSongs('p.1'),
      service.createPlaylist({ name: 'Mix', songs: [makeSong()] }),
    ]) {
      await expect(call).rejects.toMatchObject(failure('signed-out'));
    }
    expect(kit.requests).toHaveLength(1);
  });

  it('reports anything else as unknown, keeping the cause', async () => {
    const service = await setUp();
    const cause = httpError(500);
    kit.respond = throws(cause);
    await expect(service.search('x')).rejects.toMatchObject({
      failure: { kind: 'unknown' },
      cause,
    });
  });

  it('never returns a list cut short by an unreadable page', async () => {
    const service = await setUp();
    // MusicKit resolves with no data when it can't parse the response.
    kit.respond = () => undefined;
    await expect(service.search('x')).rejects.toMatchObject(failure('unknown'));
    await expect(service.getAlbumSongs('1')).rejects.toMatchObject(
      failure('unknown'),
    );
  });

  it('rejects with the reason when aborted', async () => {
    const service = await setUp();
    const reason = new Error('newer search');
    await expect(
      service.search('x', { signal: AbortSignal.abort(reason) }),
    ).rejects.toBe(reason);

    const controller = new AbortController();
    kit.respond = () => {
      controller.abort(reason);
      return searchResponse;
    };
    await expect(
      service.search('x', { signal: controller.signal }),
    ).rejects.toBe(reason);
  });
});

describe('the catalogue', () => {
  it('searches for artists, albums and songs', async () => {
    const service = await setUp();
    kit.respond = () => searchResponse;
    const artworkUrl =
      'https://is3-ssl.mzstatic.com/image/thumb/Honeymoon_3K.jpg/600x600bb.jpg';

    expect(await service.search(' beach bunny ')).toEqual({
      artists: [{ id: '1147783278', name: 'Beach Bunny' }],
      albums: [
        {
          id: '1482041821',
          title: 'Honeymoon',
          artist: 'Beach Bunny',
          artworkUrl,
          releaseYear: 2020,
          trackCount: 9,
        },
      ],
      songs: [
        {
          id: '1482041830',
          title: 'Cloud 9',
          artist: 'Beach Bunny',
          albumId: '1482041821',
          albumTitle: 'Honeymoon',
          discNumber: 1,
          trackNumber: 9,
          isrc: 'USQE91600054',
          durationMs: 147351,
          artworkUrl,
        },
      ],
    });
    expect(kit.requests).toEqual([
      expect.objectContaining({
        method: 'GET',
        path: '/v1/catalog/{{storefrontId}}/search',
        params: {
          term: 'beach bunny',
          types: 'artists,albums,songs',
          limit: 25,
        },
      }),
    ]);
  });

  it('resolves with empty lists when nothing matches', async () => {
    const service = await setUp();
    const nothing = { artists: [], albums: [], songs: [] };
    kit.respond = () => ({ results: {} });
    expect(await service.search('zzz')).toEqual(nothing);
    // Apple refuses an empty term, so it isn't sent.
    expect(await service.search('  ')).toEqual(nothing);
    expect(kit.requests).toHaveLength(1);
  });

  it("reads all of an artist's albums", async () => {
    const service = await setUp();
    const { data } = searchResponse.results.albums;
    kit.respond = ({ path }) =>
      path.includes('offset')
        ? { data }
        : { data, next: '/v1/catalog/us/artists/1/albums?offset=100' };
    expect(await service.getArtistAlbums('1')).toHaveLength(2);
    expect(kit.requests.map(({ path, params }) => [path, params])).toEqual([
      ['/v1/catalog/{{storefrontId}}/artists/1/albums', { limit: 100 }],
      ['/v1/catalog/us/artists/1/albums?offset=100', { limit: 100 }],
    ]);
  });

  it("reads all of an album's songs in order, reporting progress", async () => {
    const service = await setUp();
    const [track] = albumTracksResponse.data;
    const tracks = Array.from({ length: 450 }, (_, i) => ({
      ...track,
      id: String(i),
    }));
    const video = { id: 'v', type: 'music-videos', attributes: { name: 'V' } };
    kit.respond = ({ path }) =>
      path.includes('offset')
        ? { data: tracks.slice(300) }
        : {
            data: [...tracks.slice(0, 300), video],
            next: '/v1/catalog/us/albums/1616728060/tracks?offset=300',
          };
    const onProgress = vi.fn();

    const songs = await service.getAlbumSongs('1616728060', { onProgress });
    expect(songs.map(({ id }) => id)).toEqual(tracks.map(({ id }) => id));
    expect(songs[0]).toEqual({
      id: '0',
      title: 'Trying',
      artist: 'Ella Mai',
      albumId: '1616728060',
      albumTitle: 'Heart On My Sleeve',
      discNumber: 1,
      trackNumber: 1,
      isrc: 'USUM72203653',
      durationMs: 197314,
    });
    expect(onProgress.mock.calls.map(([loaded]) => loaded)).toEqual([301, 451]);
  });

  it("marks songs that can't be played, on albums and in searches", async () => {
    const service = await setUp();
    const [track] = albumTracksResponse.data;
    const { playParams: _, ...attributes } = track?.attributes ?? {};
    const greyedOut = { ...track, id: 'grey', attributes };
    kit.respond = ({ path }) =>
      path.endsWith('/search')
        ? { results: { songs: { data: [greyedOut, track] } } }
        : { data: [greyedOut, track] };

    const { songs } = await service.search('trying');
    for (const found of [songs, await service.getAlbumSongs('1616728060')]) {
      expect(found.map(({ id, unavailable }) => [id, unavailable])).toEqual([
        ['grey', true],
        ['1616728064', undefined],
      ]);
    }
  });

  it('keeps an ID inside its part of the address', async () => {
    const service = await setUp();
    kit.respond = () => ({ data: [] });
    await service.getAlbumSongs('../../me/x?y');
    expect(kit.requests[0]?.path).toBe(
      '/v1/catalog/{{storefrontId}}/albums/..%2F..%2Fme%2Fx%3Fy/tracks',
    );
  });
});

describe('her library', () => {
  it('reads all of her playlists', async () => {
    const service = await setUp();
    kit.respond = ({ path }) =>
      path.includes('offset')
        ? { data: [{ id: 'p.2', attributes: { name: 'Driving' } }] }
        : libraryPlaylistsResponse;
    expect(await service.getLibraryPlaylists()).toEqual([
      { id: 'p.JL6884DCbMXbx2', name: 'A-team' },
      { id: 'p.2', name: 'Driving' },
    ]);
  });

  it('reads every page of a playlist in order, asking for matches each time', async () => {
    const service = await setUp();
    const tracks = Array.from({ length: 250 }, (_, i) => ({
      ...libraryTrack,
      id: `i.${i}`,
    }));
    kit.respond = ({ path }) => {
      const offset = Number(/offset=(\d+)/.exec(path)?.[1] ?? 0);
      const end = offset + 100;
      return {
        data: tracks.slice(offset, end),
        meta: { total: 250 },
        // Apple may or may not repeat `include`; it must not be sent twice.
        ...(end < 250 && {
          next: `/v1/me/library/playlists/p.1/tracks?offset=${end}&include=catalog`,
        }),
      };
    };
    const onProgress = vi.fn();
    const { songs } = await service.getPlaylistSongs('p.1', { onProgress });

    expect(songs.map(({ id }) => id)).toEqual(tracks.map(({ id }) => id));
    expect(kit.requests.map(({ params }) => params)).toEqual([
      { limit: 100, include: 'catalog' },
      { limit: 100 },
      { limit: 100 },
    ]);
    expect(onProgress.mock.calls).toEqual([
      [100, 250],
      [200, 250],
      [250, 250],
    ]);
  });

  it('uses the matching catalogue song, which has an ISRC', async () => {
    const service = await setUp();
    const [match] = searchResponse.results.songs.data;
    kit.respond = () => ({
      data: [
        { ...libraryTrack, relationships: { catalog: { data: [match] } } },
      ],
    });
    expect(await service.getPlaylistSongs('p.1')).toEqual({
      songs: [
        expect.objectContaining({
          id: '1482041830',
          albumId: '1482041821',
          isrc: 'USQE91600054',
        }),
      ],
      unavailable: [],
    });
  });

  it('keeps an unmatched song under its library ID', async () => {
    const service = await setUp();
    kit.respond = () => ({
      data: [{ ...libraryTrack, relationships: { catalog: { data: [] } } }],
    });
    expect((await service.getPlaylistSongs('p.1')).songs).toEqual([
      {
        id: 'a.1542568135',
        title: 'Diaries (From Home)',
        artist: 'Dirk Maassen',
        albumTitle: 'Echoes',
        discNumber: 2,
        trackNumber: 3,
        durationMs: 169813,
      },
    ]);
  });

  it('only uses a version of a song that can be played', async () => {
    const service = await setUp();
    const [match] = searchResponse.results.songs.data;
    const withMatch = (track: object, catalogSong: unknown) => ({
      ...track,
      relationships: { catalog: { data: [catalogSong] } },
    });
    const unplayable = (item?: { attributes: object }) => ({
      ...item,
      attributes: { ...item?.attributes, playParams: undefined },
    });
    kit.respond = () => ({
      data: [
        withMatch(unplayable(libraryTrack), match),
        withMatch(libraryTrack, unplayable(match)),
        withMatch(unplayable(libraryTrack), unplayable(match)),
      ],
    });
    const { songs, unavailable } = await service.getPlaylistSongs('p.1');
    expect(songs.map(({ id }) => id)).toEqual(['1482041830', 'a.1542568135']);
    expect(unavailable).toEqual([
      { title: 'Diaries (From Home)', artist: 'Dirk Maassen' },
    ]);
  });

  it("lists what can't be used", async () => {
    const service = await setUp();
    kit.respond = () => ({
      data: [
        {
          id: 'i.gone',
          type: 'library-songs',
          attributes: { name: 'Gone', artistName: 'Someone' },
        },
        {
          id: 'i.video',
          type: 'library-music-videos',
          attributes: { name: 'A video', playParams: { id: 'i.video' } },
        },
      ],
    });
    expect(await service.getPlaylistSongs('p.1')).toEqual({
      songs: [],
      unavailable: [{ title: 'Gone', artist: 'Someone' }, { title: 'A video' }],
    });
  });

  it('tells an empty playlist from a missing one when Apple says "not found"', async () => {
    const service = await setUp();
    kit.respond = ({ path }) => {
      if (path.endsWith('/tracks')) throw httpError(404);
      return { data: [{ id: 'p.1' }] };
    };
    expect(await service.getPlaylistSongs('p.1')).toEqual({
      songs: [],
      unavailable: [],
    });
    kit.respond = throws(httpError(404));
    await expect(service.getPlaylistSongs('p.1')).rejects.toMatchObject(
      failure('unknown'),
    );
  });

  it('fails, rather than calling a playlist empty, when a later page is "not found"', async () => {
    const service = await setUp();
    kit.respond = ({ path }) => {
      if (path.includes('offset')) throw httpError(404);
      return {
        data: [libraryTrack],
        next: '/v1/me/library/playlists/p.1/tracks?offset=100',
      };
    };
    await expect(service.getPlaylistSongs('p.1')).rejects.toMatchObject(
      failure('unknown'),
    );
  });
});

describe('saving', () => {
  const songs = (count: number) =>
    Array.from({ length: count }, (_, i) => makeSong({ id: String(1000 + i) }));
  const posts = () => kit.requests.filter(({ method }) => method === 'POST');
  const sentIds = () =>
    posts().flatMap(({ body }) =>
      (body.data ?? body.relationships.tracks.data).map(
        ({ id }: { id: string }) => id,
      ),
    );
  /** Answers each request that adds a batch with `append`. */
  const respond =
    (
      append: (attempt: number) => unknown = () => {},
      create: () => unknown = () => createdPlaylistResponse,
    ) =>
    ({ method, path }: FakeRequest) => {
      if (method === 'GET') return libraryPlaylistsResponse;
      return path === '/v1/me/library/playlists'
        ? create()
        : append(posts().length - 1);
    };

  it('creates a playlist from a single request', async () => {
    const service = await setUp();
    kit.respond = respond();
    const saved = await service.createPlaylist({
      name: 'Mix',
      description: 'Shuffled',
      songs: [
        makeSong({ id: '1482041830' }),
        makeSong({ id: 'i.uploaded' }),
        makeSong({ id: 'a.1542568135' }),
      ],
    });
    expect(saved).toEqual({
      id: 'p.RB1AAkGsv74Zkl',
      name: 'Mix',
      simulated: false,
    });
    expect(posts()).toEqual([
      {
        method: 'POST',
        path: '/v1/me/library/playlists',
        params: {},
        body: {
          attributes: { name: 'Mix', description: 'Shuffled' },
          relationships: {
            tracks: {
              data: [
                { id: '1482041830', type: 'songs' },
                { id: 'i.uploaded', type: 'library-songs' },
                { id: 'a.1542568135', type: 'library-songs' },
              ],
            },
          },
        },
      },
    ]);
  });

  it('sends 300 songs in exactly the order given, one batch at a time', async () => {
    const service = await setUp();
    let sending = 0;
    kit.respond = async (request) => {
      expect(++sending).toBe(1);
      await Promise.resolve();
      sending--;
      return respond()(request);
    };
    const given = songs(300).reverse();
    const expected = given.map(({ id }) => id);

    const saving = service.createPlaylist({ name: 'Mix', songs: given });
    given.sort(); // Changing the list afterwards must not matter.
    given.length = 5;
    await saving;

    expect(sentIds()).toEqual(expected);
    expect(posts().map(({ path }) => path)).toEqual([
      '/v1/me/library/playlists',
      '/v1/me/library/playlists/p.RB1AAkGsv74Zkl/tracks',
      '/v1/me/library/playlists/p.RB1AAkGsv74Zkl/tracks',
    ]);
  });

  it.each([404, 429])(
    'waits and retries a batch that Apple turned away (%i)',
    async (status) => {
      const service = await setUp();
      vi.useFakeTimers({ now: Date.now() });
      kit.respond = respond((attempt) => {
        if (attempt < 3) throw httpError(status);
      });
      const saving = service.createPlaylist({ name: 'Mix', songs: songs(150) });
      await vi.runAllTimersAsync();
      await expect(saving).resolves.toMatchObject({ simulated: false });
      expect(posts()).toHaveLength(4);
    },
  );

  it.each([
    ['the connection drops', connectionLost(), 'offline', 3],
    ['the server fails', httpError(500), 'unknown', 3],
    ['the sign-in expires', httpError(403), 'signed-out', 3],
    ['Apple keeps refusing', httpError(429), 'rate-limited', 6],
  ])(
    'reports what was and was not saved when %s partway',
    async (_when, error, cause, requests) => {
      const service = await setUp();
      vi.useFakeTimers({ now: Date.now() });
      kit.respond = respond((attempt) => {
        if (attempt > 1) throw error;
      });
      const given = songs(300);
      const saving = service
        .createPlaylist({ name: 'Mix', songs: given })
        .catch((e: unknown) => e);
      await vi.runAllTimersAsync();

      expect(await saving).toMatchObject({
        failure: {
          kind: 'partial-save',
          playlist: { id: 'p.RB1AAkGsv74Zkl', name: 'Mix', simulated: false },
          saved: given.slice(0, 200),
          unsaved: given.slice(200),
        },
        cause: { failure: { kind: cause } },
      });
      expect(posts()).toHaveLength(requests);
    },
  );

  it.each([
    ['the connection drops', connectionLost()],
    ['the server fails', httpError(500)],
  ])(
    'does not retry, or claim to know, when %s while creating',
    async (_when, error) => {
      const service = await setUp();
      kit.respond = respond(undefined, throws(error));
      await expect(
        service.createPlaylist({ name: 'Mix', songs: songs(3) }),
      ).rejects.toMatchObject(failure('save-unconfirmed'));
      expect(posts()).toHaveLength(1);
    },
  );

  it('does not claim success when the reply has no playlist in it', async () => {
    const service = await setUp();
    kit.respond = respond(undefined, () => undefined);
    await expect(
      service.createPlaylist({ name: 'Mix', songs: songs(3) }),
    ).rejects.toMatchObject(failure('save-unconfirmed'));
  });

  it('says so when Apple refused, so nothing was created', async () => {
    const service = await setUp();
    kit.respond = respond(undefined, throws(httpError(429)));
    await expect(
      service.createPlaylist({ name: 'Mix', songs: songs(3) }),
    ).rejects.toMatchObject(failure('rate-limited'));
    kit.respond = respond(undefined, throws(httpError(403)));
    await expect(
      service.createPlaylist({ name: 'Mix', songs: songs(3) }),
    ).rejects.toMatchObject(failure('signed-out'));
  });

  it('checks the connection first, so that being offline is not in doubt', async () => {
    const service = await setUp();
    kit.respond = throws(connectionLost());
    await expect(
      service.createPlaylist({ name: 'Mix', songs: songs(3) }),
    ).rejects.toMatchObject(failure('offline'));
    expect(kit.requests.map(({ method }) => method)).toEqual(['GET']);
  });
});

it('never logs, or puts a token in an address', async () => {
  const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
  const logs = methods.map((method) => vi.spyOn(console, method));
  const service = await setUp();
  kit.respond = throws(httpError(500));
  const error = await service.search('x').catch((e: unknown) => e);
  await service
    .createPlaylist({ name: 'Mix', songs: [makeSong()] })
    .catch(() => {});

  for (const log of logs) expect(log).not.toHaveBeenCalled();
  expect(JSON.stringify(kit.requests)).not.toContain(validToken);
  expect(String(error)).not.toContain(validToken);
});
