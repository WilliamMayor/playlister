/**
 * THROWAWAY: finds out how MusicKit plays a mix with a real account, for #8w7.
 * Only the dev server serves it, at /playback-trial.html. Delete it, and
 * playback-trial.html, before the player is reviewed.
 *
 * The report must never hold a token, so it takes named fields from errors and
 * only the host from addresses.
 */
import { createMusicService } from './music/createMusicService.ts';
import type { Song } from './music/types.ts';

interface Item {
  id: string;
  playbackType?: number;
}

/** What musickit.js 3.2646.0 has and the app doesn't use yet. */
interface Player {
  version?: string;
  shuffleMode: number;
  repeatMode: number;
  autoplayEnabled: boolean;
  readonly isPlaying: boolean;
  readonly nowPlayingItem?: Item;
  readonly currentPlaybackDuration: number;
  readonly queue: { items: Item[] };
  hasMusicSubscription(): Promise<boolean>;
  setQueue(options: object): Promise<unknown>;
  changeToMediaItem(id: string): Promise<unknown>;
  play(): Promise<unknown>;
  pause(): Promise<unknown>;
  skipToNextItem(): Promise<unknown>;
  skipToPreviousItem(): Promise<unknown>;
  seekToTime(seconds: number): Promise<unknown>;
  addEventListener(name: string, listener: (event: never) => void): void;
}

const PLAYBACK_TYPES = ['none', 'PREVIEW', 'full, unprotected', 'full'];
const STATES =
  'none loading playing paused stopped ended seeking unused waiting stalled completed'.split(
    ' ',
  );

const service = createMusicService(import.meta.env.VITE_APPLE_MUSIC_TOKEN);
const lines: string[] = [];
const started = performance.now();
let songs: Song[] = [];
let queued: Song[] | undefined;
let isWired = false;

function get<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No #${id}`);
  return element as T;
}

function log(text: string) {
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  lines.push(`${seconds}s ${text}`);
  get('report').textContent = lines.join('\n');
}

function describe(error: unknown): string {
  const { name, message, reason, failure, data } = (error ?? {}) as {
    name?: string;
    message?: string;
    reason?: string;
    failure?: { kind: string };
    data?: { status?: unknown; failureType?: unknown };
  };
  return [
    name,
    reason && `reason ${reason}`,
    failure && `failure ${failure.kind}`,
    data?.status !== undefined && `status ${data.status}`,
    data?.failureType !== undefined && `failureType ${data.failureType}`,
    message?.replaceAll(/https?:\S+/g, '[address]').slice(0, 200),
  ]
    .filter(Boolean)
    .join(' | ');
}

const place = (id: string | undefined) => {
  const index = songs.findIndex((song) => song.id === id);
  return index < 0 ? `unknown song (${id})` : `song ${index + 1}`;
};

/** Runs something she pressed, and records how long it took or why it failed. */
async function attempt(name: string, action: () => Promise<unknown>) {
  const start = performance.now();
  log(`> ${name}`);
  try {
    await action();
    log(`  ${name}: done in ${Math.round(performance.now() - start)}ms`);
  } catch (error) {
    log(`  ${name}: FAILED | ${describe(error)}`);
  }
}

function player(): Player {
  const { MusicKit } = globalThis as unknown as {
    MusicKit: { version?: string; getInstance(): Player };
  };
  const music = MusicKit.getInstance();
  if (isWired) return music;
  isWired = true;
  // Apple's own error window would cover the page. The app would turn it off
  // when it configures MusicKit, with `suppressErrorDialog`.
  Object.assign(music, { _playbackErrorDialog: false });
  log(`MusicKit ${MusicKit.version} | ${navigator.userAgent}`);
  music.addEventListener(
    'playbackStateDidChange',
    ({ state }: { state: number }) => {
      const item = music.nowPlayingItem;
      const type = PLAYBACK_TYPES[item?.playbackType ?? 0];
      const extra =
        state === 2
          ? ` | ${type} | ${Math.round(music.currentPlaybackDuration)}s long`
          : '';
      log(`  state: ${STATES[state] ?? state} | ${place(item?.id)}${extra}`);
    },
  );
  music.addEventListener(
    'nowPlayingItemDidChange',
    ({ item }: { item?: Item }) => {
      log(`  now on: ${item ? place(item.id) : 'nothing'}`);
      showCurrent(item?.id);
    },
  );
  music.addEventListener(
    'mediaItemStateDidChange',
    (item: { id?: string; state?: unknown }) => {
      log(`  item state: ${item?.state} | ${place(item?.id)}`);
    },
  );
  for (const name of ['mediaPlaybackError', 'drmUnsupported']) {
    music.addEventListener(name, (event: unknown) => {
      log(`  event ${name} | ${describe(event)}`);
    });
  }
  return music;
}

function showCurrent(id: string | undefined) {
  const index = songs.findIndex((song) => song.id === id);
  const song = songs[index];
  get('now').textContent = song
    ? `${index + 1} of ${songs.length}: ${song.title}`
    : 'Nothing playing';
  for (const [at, button] of [
    ...get('songs').querySelectorAll('button'),
  ].entries()) {
    if (at === index) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
}

async function press(song: Song) {
  const music = player();
  if (queued === songs) {
    await attempt(`press ${place(song.id)}`, () =>
      music.changeToMediaItem(song.id),
    );
    return;
  }
  music.shuffleMode = 0;
  music.repeatMode = 0;
  music.autoplayEnabled = false;
  let ids = songs.map(({ id }) => id);
  await attempt(`queue ${ids.length} from ${place(song.id)}`, async () => {
    log(`  subscription: ${await music.hasMusicSubscription()}`);
    try {
      await music.setQueue({ songs: ids });
    } catch (error) {
      // One song Apple can't find makes it refuse them all, naming those.
      const { reason, data } = error as { reason?: string; data?: Item[] };
      if (reason !== 'NOT_FOUND' || !Array.isArray(data)) throw error;
      const lost = new Set(data.map(({ id }) => id));
      log(`  not found, so left out: ${[...lost].map(place).join(', ')}`);
      ids = ids.filter((id) => !lost.has(id));
      if (!ids.length) throw error;
      await music.setQueue({ songs: ids });
    }
    queued = songs;
    const got = music.queue.items.map(({ id }) => id);
    const kept = ids.filter((id) => got.includes(id));
    log(
      `  queue: sent ${ids.length}, got ${got.length} | order ${
        kept.join() === got.join() ? 'matches' : 'DIFFERS'
      } | missing: ${
        ids
          .filter((id) => !got.includes(id))
          .map(place)
          .join(', ') || 'none'
      }`,
    );
    // Not play(), which reports success when a song failed to load.
    await music.changeToMediaItem(song.id);
  });
}

/** Which of Apple's servers were used, and how lookups of songs went. */
function network(): string {
  const entries = performance.getEntriesByType(
    'resource',
  ) as PerformanceResourceTiming[];
  const count = (keys: string[]) => {
    const totals = new Map<string, number>();
    for (const key of keys) totals.set(key, (totals.get(key) ?? 0) + 1);
    return [...totals].map(([key, total]) => `${key} ×${total}`).join(', ');
  };
  const urls = entries.map(({ name, responseStatus }) => ({
    url: new URL(name),
    responseStatus,
  }));
  const lookups = urls.filter(({ url }) => /\/songs\/?$/.test(url.pathname));
  return [
    `Hosts: ${count(urls.map(({ url }) => url.host || url.protocol))}`,
    `Song lookups by status: ${count(lookups.map(({ responseStatus }) => String(responseStatus)))}`,
  ].join('\n');
}

const signedIn = () => service.getSignInState() === 'signed-in';

async function listPlaylists() {
  if (!signedIn()) return;
  get('signed-in').textContent = 'Signed in. Loading playlists…';
  await attempt('list playlists', async () => {
    const playlists = await service.getLibraryPlaylists();
    get('playlist').replaceChildren(
      ...playlists.map(({ id, name }) => new Option(name, id)),
    );
    get('signed-in').textContent = 'Signed in.';
  });
}

get('sign-in').addEventListener('click', () =>
  attempt('sign in', () => service.signIn()),
);
service.onSignInStateChange(listPlaylists);

get('load').addEventListener('click', () =>
  attempt('load songs', async () => {
    const { value } = get<HTMLSelectElement>('playlist');
    const found = await service.getPlaylistSongs(value);
    // A mix never repeats a song.
    songs = [...new Map(found.songs.map((song) => [song.id, song])).values()];
    const library = songs.filter(({ id }) => !/^\d+$/.test(id)).length;
    log(
      `  ${songs.length} songs, ${library} only in the library, ${found.unavailable.length} unavailable`,
    );
    get('songs').replaceChildren(
      ...songs.map((song) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${song.title} – ${song.artist}`;
        button.addEventListener('click', () => press(song));
        const row = document.createElement('li');
        row.append(button);
        return row;
      }),
    );
  }),
);

get('toggle').addEventListener('click', () => {
  const music = player();
  return music.isPlaying
    ? attempt('pause', () => music.pause())
    : attempt('play', () => music.play());
});
get('next').addEventListener('click', () =>
  attempt('next', () => player().skipToNextItem()),
);
get('previous').addEventListener('click', () =>
  attempt('previous', () => player().skipToPreviousItem()),
);
get('near-end').addEventListener('click', () => {
  const music = player();
  return attempt('jump near the end', () =>
    music.seekToTime(Math.max(0, music.currentPlaybackDuration - 10)),
  );
});
get('copy').addEventListener('click', async () => {
  const report = `${lines.join('\n')}\n${network()}`;
  try {
    await navigator.clipboard.writeText(report);
    get('copied').textContent = 'Copied.';
  } catch {
    get('report').textContent = report;
    get('copied').textContent =
      'Couldn’t copy. Select the text under Report instead.';
  }
});

// Browsers hide errors nobody caught in a script from another site, so one that
// MusicKit doesn't catch may only show as an item state of 5, 6 or 7.
window.addEventListener('unhandledrejection', ({ reason }) =>
  log(`  unhandled | ${describe(reason)}`),
);
for (const name of ['online', 'offline']) {
  window.addEventListener(name, () => log(`  browser went ${name}`));
}
document.addEventListener('visibilitychange', () =>
  log(`  page ${document.visibilityState}`),
);
