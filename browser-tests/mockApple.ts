import type { Page, Route } from '@playwright/test';

/** JSON to reply with, or an HTTP status for Apple refusing. */
type Reply = object | number | 'offline';

/** The parts of an album, song or playlist that tests change. */
export interface Resource {
  id: string;
  type: string;
  attributes: {
    name: string;
    artistName?: string;
    albumName?: string;
    trackNumber?: number;
  };
}

/** Statuses to answer requests with. Anything else is answered normally. */
export interface MockApple {
  /** For each personal request, such as reading her playlists. */
  personalStatus: number;
  catalogStatus: number;
  /** Of the three songs on Real Album, the ones Apple won't play. */
  unplayable: number[];
  /** The words of each search. */
  searches: string[];
  /**
   * Replaces the usual reply to any request except saving. Return undefined to
   * leave it alone, or a promise to hold it back.
   */
  override?:
    | ((url: URL) => Reply | undefined | Promise<Reply | undefined>)
    | undefined;
  /** Attributes to change on everything in the usual replies. */
  edit?: (resource: Resource) => Partial<Resource['attributes']>;
  /**
   * Answers a request about her library, in place of the usual three
   * playlists. `path` includes the query.
   */
  respond?: (path: string) => Reply | Promise<Reply>;
  /** What she does in Apple's sign-in window, unless the browser blocks it. */
  signInWindow: 'accept' | 'close' | 'blocked';
  signOutWorks: boolean;
  /** For creating a playlist, or 'lost' for a reply that never arrives. */
  createStatus: number | 'lost';
  /** The name and song IDs of each playlist she has made. */
  created: { name: string; songIds: string[] }[];
  /** Why songs can't be played, by ID: one of MusicKit's codes, or 'hold'. */
  playbackErrors: Record<string, string>;
  isSubscribed: boolean;
}

/** Invented music. Song 2 on album 3 has the ID 302. */
const albums = [
  { id: 1, title: 'Harbour Lights', artist: 'The Paper Kites Club', songs: 8 },
  { id: 2, title: 'Kitchen Disco', artist: 'Marla Quinn', songs: 7 },
  { id: 3, title: 'Night Bus', artist: 'Oslo Parade', songs: 6 },
  {
    id: 4,
    title: 'Wildflower Motorway',
    artist: 'June & the Lanterns',
    songs: 7,
  },
  {
    id: 5,
    title: 'The Best of June & the Lanterns',
    artist: 'June & the Lanterns',
    songs: 3,
  },
];
type MockAlbum = (typeof albums)[number];

/** Found only by searching for "real". */
const realAlbum: MockAlbum = {
  id: 900,
  title: 'Real Album',
  artist: 'The Subscribers',
  songs: 3,
};
/** Her playlists have songs from this one. No search finds it. */
const postcards: MockAlbum = {
  id: 7,
  title: 'Postcards',
  artist: 'The Paper Kites Club',
  songs: 10,
};
const playlists = [
  { id: 'p.motorway', name: 'Motorway Singalong', songs: 10 },
  { id: 'p.kitchen', name: 'Kitchen Disco', songs: 9 },
  // And one that can't be used.
  { id: 'p.quiet', name: 'Quiet Sunday', songs: 7 },
];
const june = {
  id: '40',
  type: 'artists',
  attributes: { name: 'June & the Lanterns' },
};

/**
 * New artists for related songs, each like the artists named. The first is a
 * poor match: Apple lists it for all of hers, but its own list has none of them.
 */
const newArtists = [
  { name: 'Everywhere Famous', like: [] },
  { name: 'Saltmarsh Radio', like: ['The Paper Kites Club', 'Oslo Parade'] },
  { name: 'Copper Finch', like: ['June & the Lanterns', 'Marla Quinn'] },
  { name: 'The Tin Weather', like: ['The Paper Kites Club'] },
  { name: 'Hattie Vale', like: ['June & the Lanterns'] },
  { name: 'Neon Allotment', like: ['Marla Quinn'] },
  { name: 'Last Tram Home', like: ['Oslo Parade'] },
  { name: 'Pebble Orchestra', like: ['The Paper Kites Club'] },
  { name: 'Moth & Ember', like: ['June & the Lanterns'] },
  { name: 'Disco Pantry', like: ['Marla Quinn'] },
  { name: 'Fjord Motel', like: ['Oslo Parade'] },
  { name: 'Small Hours Society', like: ['The Subscribers'] },
  { name: 'Lantern Moths', like: ['June & the Lanterns'] },
  { name: 'Greta Holloway', like: ['The Paper Kites Club'] },
  { name: 'Velvet Teapot', like: ['Marla Quinn'] },
  { name: 'Northern Platform', like: ['Oslo Parade'] },
].map((artist, index) => ({ ...artist, id: String(5000 + index) }));

const albumItem = ({ id, title, artist, songs }: MockAlbum) => ({
  id: String(id),
  type: 'albums',
  attributes: {
    name: title,
    artistName: artist,
    trackCount: songs,
    // Missing from one, as Apple may leave it out.
    ...(id !== realAlbum.id && {
      releaseDate: `${2015 + (id % 1000)}-05-21`,
    }),
  },
});

function songItems(album: MockAlbum) {
  return Array.from({ length: album.songs }, (_, index) => {
    const id = String(album.id * 100 + index + 1);
    return {
      id,
      type: 'songs',
      attributes: {
        name: `${album.title} ${index + 1}`,
        artistName: album.artist,
        albumName: album.title,
        discNumber: 1,
        trackNumber: index + 1,
        url: `https://music.apple.com/gb/album/x/${album.id}?i=${id}`,
        playParams: { id, kind: 'song' },
      },
    };
  });
}

const realSongs = (unplayable: number[]) =>
  [1, 2, 3].map((index) => ({
    id: `90${index}`,
    type: 'songs',
    // No link, so no album ID, as Apple may leave it out.
    attributes: {
      name: `Real Song ${index}`,
      artistName: realAlbum.artist,
      albumName: realAlbum.title,
      discNumber: 1,
      trackNumber: index,
      ...(!unplayable.includes(index) && {
        playParams: { id: `90${index}`, kind: 'song' },
      }),
    },
  }));

/** In her library, songs have other IDs, and lead to the catalogue's. */
function playlistTracks(id: string | undefined) {
  const playlist = playlists.find((candidate) => candidate.id === id);
  const tracks = songItems(postcards)
    .slice(0, playlist?.songs)
    .map((song) => ({
      id: `i.${song.id}`,
      type: 'library-songs',
      attributes: song.attributes,
      relationships: { catalog: { data: [song] } },
    }));
  const video = {
    id: 'i.video',
    type: 'library-music-videos',
    attributes: { name: 'Rainy Window', artistName: 'The Made-Up Band' },
  };
  return playlist?.name === 'Quiet Sunday' ? [...tracks, video] : tracks;
}

/** A reply listing enough albums by one artist to scroll through. */
export const manyAlbums = () => ({
  data: Array.from({ length: 60 }, (_, index) =>
    albumItem({
      id: 1000 + index,
      title: `Album ${index + 1}`,
      artist: june.attributes.name,
      songs: 5,
    }),
  ),
});

function search(term: string, unplayable: number[]) {
  if (term.startsWith('lantrens')) return {};
  if (term.startsWith('real')) {
    return {
      albums: { data: [albumItem(realAlbum)] },
      songs: { data: realSongs(unplayable) },
    };
  }
  const songs = albums.flatMap(songItems).slice(0, 25); // As many as we ask for.
  for (const { attributes } of songs) {
    if (term !== 'lanterns') attributes.name += ` (${term})`;
  }
  return {
    artists: { data: [june] },
    albums: { data: albums.map(albumItem) },
    songs: { data: songs },
  };
}

const artistIdOf = (name: string) =>
  name === june.attributes.name
    ? june.id
    : String(
        100 + albums.concat(realAlbum).findIndex((a) => a.artist === name),
      );

const artistItem = (id: string, name: string) => ({
  id,
  type: 'artists',
  attributes: { name },
});

/** Six songs each. The third by Hattie Vale, 500403, is a live recording. */
function newSongItems({ id, name }: (typeof newArtists)[number]) {
  return Array.from({ length: 6 }, (_, index) => {
    const songId = `${id}0${index + 1}`;
    const isLive = songId === '500403';
    return {
      id: songId,
      type: 'songs',
      attributes: {
        name: `${name} Song ${index + 1}${isLive ? ' (Live)' : ''}`,
        artistName: name,
        albumName: `Introducing ${name}`,
        discNumber: 1,
        trackNumber: index + 1,
        url: `https://music.apple.com/gb/album/x/${id}?i=${songId}`,
        playParams: { id: songId, kind: 'song' },
      },
    };
  });
}

/** The requests made to find related songs, which ask by ID. */
function lookUp(url: URL, ids: string[]): object {
  if (url.pathname.endsWith('/songs')) {
    const known = [
      ...[...albums, postcards].flatMap(songItems),
      ...realSongs([]),
    ];
    return {
      data: known
        .filter(({ id }) => ids.includes(id))
        .map((song) => {
          const { artistName } = song.attributes;
          const artist = artistItem(artistIdOf(artistName), artistName);
          return { ...song, relationships: { artists: { data: [artist] } } };
        }),
    };
  }
  const hers = [...new Set([...albums, realAlbum].map(({ artist }) => artist))];
  return {
    data: [
      ...newArtists.map((artist) => ({
        ...artistItem(artist.id, artist.name),
        views: {
          'similar-artists': {
            data: artist.like.map((name) => artistItem(artistIdOf(name), name)),
          },
          'top-songs': { data: newSongItems(artist) },
        },
      })),
      ...hers.map((name) => ({
        ...artistItem(artistIdOf(name), name),
        views: {
          'similar-artists': {
            data: newArtists
              .filter(({ like }) => !like.length || like.includes(name))
              .map((artist) => artistItem(artist.id, artist.name)),
          },
        },
      })),
    ].filter(({ id }) => ids.includes(id)),
  };
}

function usualReply(url: URL, unplayable: number[]): object {
  const ids = url.searchParams.get('ids');
  if (ids) return lookUp(url, ids.split(','));
  const [, kind, id, part] =
    /\/(albums|artists|playlists)(?:\/([^/]+)(?:\/(\w+))?)?$/.exec(
      url.pathname,
    ) ?? [];
  if (url.pathname.endsWith('/search')) {
    return { results: search(url.searchParams.get('term') ?? '', unplayable) };
  }
  if (kind === 'playlists') {
    if (part === 'tracks') return { data: playlistTracks(id) };
    return {
      data: playlists.map(({ id, name }) => ({
        id,
        type: 'library-playlists',
        attributes: { name },
      })),
    };
  }
  if (kind === 'artists') {
    const { name } = june.attributes;
    return {
      data: albums.filter(({ artist }) => artist === name).map(albumItem),
    };
  }
  if (id === String(realAlbum.id)) return { data: realSongs(unplayable) };
  const album = albums.find((candidate) => String(candidate.id) === id);
  return { data: album ? songItems(album) : [] };
}

/** Applies `edit` to every album, song and playlist in a reply. */
function editAll(reply: unknown, edit: NonNullable<MockApple['edit']>): object {
  return JSON.parse(JSON.stringify(reply), (_key, value) =>
    value?.attributes
      ? { ...value, attributes: { ...value.attributes, ...edit(value) } }
      : value,
  );
}

/** Stands in for Apple's script and API. */
export async function mockApple(page: Page): Promise<MockApple> {
  const mock: MockApple = {
    personalStatus: 200,
    catalogStatus: 200,
    unplayable: [],
    searches: [],
    signInWindow: 'accept',
    signOutWorks: true,
    createStatus: 201,
    created: [],
    playbackErrors: {},
    isSubscribed: true,
  };
  // The container has no network, which would make a closed window look like
  // being offline.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'onLine', { get: () => true }),
  );
  // Not all of `mock`, because a function can't be passed to the page.
  await page.exposeFunction('readMockApple', () => ({
    signInWindow: mock.signInWindow,
    signOutWorks: mock.signOutWorks,
    playbackErrors: mock.playbackErrors,
    isSubscribed: mock.isSubscribed,
  }));
  await page.route('https://js-cdn.music.apple.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `(${mockMusicKit})()`,
    }),
  );
  await page.route('https://api.music.apple.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'POST') return create(route, mock);
    if (url.pathname.endsWith('/search')) {
      mock.searches.push(url.searchParams.get('term') ?? '');
    }
    const reply = await findReply(url, mock);
    if (reply === 'offline') return route.abort('internetdisconnected');
    const [status, json] =
      typeof reply === 'number' ? [reply, {}] : [200, reply];
    const headers = { 'access-control-allow-origin': '*' };
    await route.fulfill({ status, headers, json }).catch(() => {
      // The request may have been aborted meanwhile.
    });
  });
  return mock;
}

async function findReply(url: URL, mock: MockApple): Promise<Reply> {
  const isPersonal = url.pathname.startsWith('/v1/me/');
  const status = isPersonal ? mock.personalStatus : mock.catalogStatus;
  if (status !== 200) return status;
  const replaced = await mock.override?.(url);
  if (replaced !== undefined) return replaced;
  if (isPersonal && mock.respond)
    return mock.respond(url.pathname + url.search);
  const usual = usualReply(url, mock.unplayable);
  return mock.edit ? editAll(usual, mock.edit) : usual;
}

function create(route: Route, mock: MockApple) {
  if (mock.createStatus === 'lost') return route.abort();
  if (mock.createStatus === 201) {
    const { attributes, relationships } = route.request().postDataJSON();
    const songs: { id: string }[] = relationships.tracks.data;
    const songIds = songs.map(({ id }) => id);
    mock.created.push({ name: attributes.name, songIds });
  }
  return route.fulfill({
    status: mock.createStatus,
    headers: { 'access-control-allow-origin': '*' },
    json: { data: [{ id: `p.${mock.created.length}` }] },
  });
}

/** Holds back the reply to a save until the returned function is called. */
export async function holdSave(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('https://api.music.apple.com/v1/me/**', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  return release;
}

/** Skips signing in, as for someone who did so on an earlier visit. */
export async function startSignedIn(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('mock-musickit-user', 'signed in'),
  );
}

/** What can be heard, such as "101 playing", or '' for nothing. */
export const heard = (page: Page) =>
  page.evaluate(() => (window as unknown as MockWindow).mockPlayer.heard());

/** The song that is playing ends, and MusicKit goes to the next by itself. */
export const finishSong = (page: Page) =>
  page.evaluate(() => (window as unknown as MockWindow).mockPlayer.finish());

interface MockWindow {
  mockPlayer: { heard(): string; finish(): Promise<void> };
}

/** Runs in the page. Behaves as src/music/apple/fakeMusicKit.ts explains. */
function mockMusicKit() {
  const KEY = 'mock-musickit-user';
  type Listener = (event: object) => void;
  const listeners: Record<string, Listener[]> = {};
  const say = (name: string, event: object) => {
    for (const listener of listeners[name] ?? []) listener(event);
  };
  const tell = (authorizationStatus: number) =>
    say('authorizationStatusDidChange', { authorizationStatus });
  const readMock = () =>
    (
      window as unknown as {
        readMockApple: () => Promise<
          Pick<
            MockApple,
            'signInWindow' | 'signOutWorks' | 'playbackErrors' | 'isSubscribed'
          >
        >;
      }
    ).readMockApple();
  // The browser may block storage, and then a sign-in lasts until a reload.
  let isSignedIn = false;
  const remember = (next: boolean) => {
    isSignedIn = next;
    try {
      if (next) localStorage.setItem(KEY, 'signed in');
      else localStorage.removeItem(KEY);
    } catch {}
  };
  // Its states: 2 is playing, 3 paused, 4 stopped and 10 the end of the queue.
  let items: { id: string }[] = [];
  let current: { id: string } | undefined;
  let state = 0;
  const become = (next: number) => {
    state = next;
    say('playbackStateDidChange', { state });
  };
  const setCurrent = (item: typeof current) => {
    current = item;
    say('nowPlayingItemDidChange', { item });
  };
  async function start(item: { id: string }) {
    const { playbackErrors } = await readMock();
    const reason = playbackErrors[item.id];
    if (reason === 'hold') await new Promise(() => {});
    if (reason) {
      say('mediaItemStateDidChange', { id: item.id, state: 7 });
      throw Object.assign(new Error(reason), { reason });
    }
    setCurrent(item);
    become(2);
  }
  Object.assign(window, {
    mockPlayer: {
      heard: () =>
        current ? `${current.id} ${state === 2 ? 'playing' : 'paused'}` : '',
      async finish() {
        const next = items[current ? items.indexOf(current) + 1 : 0];
        setCurrent(undefined);
        if (next) await start(next).catch(() => {});
        else become(10);
      },
    },
  });
  const instance = {
    volume: 1,
    get playbackState() {
      return state;
    },
    get nowPlayingItem() {
      return current;
    },
    get queue() {
      return { items };
    },
    hasMusicSubscription: async () => (await readMock()).isSubscribed,
    async setQueue({ songs }: { songs: string[] }) {
      await instance.stop();
      items = songs.map((id) => ({ id }));
    },
    async playLater({ songs }: { songs: string[] }) {
      items = [...items, ...songs.map((id) => ({ id }))];
    },
    async changeToMediaItem(id: string) {
      const item = items.find((candidate) => candidate.id === id);
      if (!item) throw new Error('Not in the queue.');
      await start(item);
    },
    async play() {
      if (current) become(2);
    },
    async pause() {
      if (current) become(3);
    },
    async stop() {
      if (!current) return;
      setCurrent(undefined);
      become(4);
    },
    get isAuthorized() {
      try {
        return localStorage.getItem(KEY) !== null;
      } catch {
        return isSignedIn;
      }
    },
    async authorize() {
      if (instance.isAuthorized) return;
      // A browser may block a window that isn't opened by the press itself, and
      // then MusicKit never answers.
      const isFromPress = window.event?.type === 'click';
      const { signInWindow } = await readMock();
      if (!isFromPress || signInWindow === 'blocked') {
        await new Promise(() => {});
      }
      if (signInWindow === 'close') {
        tell(0);
        throw new Error('Unauthorized');
      }
      remember(true);
      tell(3);
    },
    async unauthorize() {
      const { signOutWorks } = await readMock();
      if (!signOutWorks) throw new TypeError('Failed to fetch');
      remember(false);
      tell(0);
    },
    addEventListener(name: string, listener: Listener) {
      listeners[name] = [...(listeners[name] ?? []), listener];
    },
    api: {
      async music(
        path: string,
        params: Record<string, string> = {},
        options: { fetchOptions?: RequestInit } = {},
      ) {
        const url = new URL(path, 'https://api.music.apple.com');
        for (const [name, value] of Object.entries(params)) {
          url.searchParams.set(name, value);
        }
        const data = await fetch(url, options.fetchOptions);
        if (!data.ok) throw Object.assign(new Error('refused'), { data });
        return { data: await data.json() };
      },
    },
  };
  Object.assign(window, { MusicKit: { configure: async () => instance } });
  document.dispatchEvent(new Event('musickitloaded'));
}
