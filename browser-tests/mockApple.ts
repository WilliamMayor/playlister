import type { Page, Route } from '@playwright/test';

/** JSON to reply with, or an HTTP status for Apple refusing. */
type Reply = object | number;

/** Statuses to answer requests with. Anything else is answered normally. */
export interface MockApple {
  /** For each personal request, such as reading her playlists. */
  personalStatus: number;
  catalogStatus: number;
  /** Of the three songs in the catalogue, the ones Apple won't play. */
  unplayable: number[];
  /**
   * Answers a request about her library, which is otherwise empty. `path`
   * includes the query.
   */
  respond?: (path: string) => Reply | Promise<Reply>;
  /** What she does in Apple's sign-in window, unless the browser blocks it. */
  signInWindow: 'accept' | 'close' | 'blocked';
  signOutWorks: boolean;
  /** For creating a playlist, or 'lost' for a reply that never arrives. */
  createStatus: number | 'lost';
  /** The name and song IDs of each playlist she has made. */
  created: { name: string; songIds: string[] }[];
}

const song = (index: number, isPlayable: boolean) => ({
  id: `90${index}`,
  type: 'songs',
  attributes: {
    name: `Real Song ${index}`,
    artistName: 'The Subscribers',
    albumName: 'Real Album',
    discNumber: 1,
    trackNumber: index,
    ...(isPlayable && { playParams: { id: `90${index}`, kind: 'song' } }),
  },
});
const album = {
  id: '900',
  type: 'albums',
  attributes: {
    name: 'Real Album',
    artistName: 'The Subscribers',
    trackCount: 3,
  },
};

function usualReply({ pathname }: URL, unplayable: number[]): object {
  const songs = {
    data: [1, 2, 3].map((index) => song(index, !unplayable.includes(index))),
  };
  if (pathname.endsWith('/search')) {
    return { results: { albums: { data: [album] }, songs } };
  }
  if (pathname.endsWith('/tracks')) return songs;
  return { data: [] };
}

/** Stands in for Apple's script and API. */
export async function mockApple(page: Page): Promise<MockApple> {
  const mock: MockApple = {
    personalStatus: 200,
    catalogStatus: 200,
    unplayable: [],
    signInWindow: 'accept',
    signOutWorks: true,
    createStatus: 201,
    created: [],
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
    const isPersonal = url.pathname.startsWith('/v1/me/');
    let status = isPersonal ? mock.personalStatus : mock.catalogStatus;
    let json = usualReply(url, mock.unplayable);
    if (isPersonal && status === 200 && mock.respond) {
      const reply = await mock.respond(url.pathname + url.search);
      if (typeof reply === 'number') status = reply;
      else json = reply;
    }
    const headers = { 'access-control-allow-origin': '*' };
    await route.fulfill({ status, headers, json }).catch(() => {
      // The request may have been aborted meanwhile.
    });
  });
  return mock;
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

/** Skips signing in, as for someone who did so on an earlier visit. */
export async function startSignedIn(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('mock-musickit-user', 'signed in'),
  );
}

/** Runs in the page. Behaves as src/music/apple/fakeMusicKit.ts explains. */
function mockMusicKit() {
  const KEY = 'mock-musickit-user';
  type Listener = (event: { authorizationStatus: number }) => void;
  const listeners: Listener[] = [];
  const tell = (authorizationStatus: number) => {
    for (const listener of listeners) listener({ authorizationStatus });
  };
  const readMock = () =>
    (
      window as unknown as {
        readMockApple: () => Promise<
          Pick<MockApple, 'signInWindow' | 'signOutWorks'>
        >;
      }
    ).readMockApple();
  const instance = {
    get isAuthorized() {
      return localStorage.getItem(KEY) !== null;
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
      localStorage.setItem(KEY, 'signed in');
      tell(3);
    },
    async unauthorize() {
      const { signOutWorks } = await readMock();
      if (!signOutWorks) throw new TypeError('Failed to fetch');
      localStorage.removeItem(KEY);
      tell(0);
    },
    addEventListener(_name: string, listener: Listener) {
      listeners.push(listener);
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
