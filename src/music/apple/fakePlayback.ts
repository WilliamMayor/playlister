import type { MediaItem, MusicKitEvents } from './musicKit.ts';

/** What MusicKit throws, with one of its own codes. */
export function musicKitError(reason: string, data?: unknown): Error {
  return Object.assign(new Error(reason), { reason, data });
}

/** MusicKit's own numbers, from musickit.js 3.2646.0. */
export const playback = {
  none: 0,
  loading: 1,
  playing: 2,
  paused: 3,
  stopped: 4,
  ended: 5,
  waiting: 8,
  completed: 10,
};
const itemState: Record<string, number> = {
  CONTENT_UNAVAILABLE: 5,
  CONTENT_RESTRICTED: 6,
};

export interface FakePlayback {
  /** The song IDs in each request to look songs up. */
  readonly lookups: string[][];
  /** Each song that began, in order. */
  readonly heard: string[];
  /** Songs Apple can't find, which make it refuse a whole lookup. */
  notFound: string[];
  /** Songs the queue leaves out without saying so. */
  leftOut: string[];
  /** Why a song fails to load, by ID. */
  failures: Record<string, Error>;
  /** Makes the next lookup fail. */
  lookupError?: Error | undefined;
  /** Holds back the reply to each lookup made while this is set. */
  holdLookups?: Promise<void> | undefined;
  /** `play()` does nothing and says nothing, as for a lost connection. */
  ignoresPlay: boolean;
  isSubscribed: boolean | Error;
  /** False in a browser without copy protection. */
  canPlayFull: boolean;
  /** Holds back each song from loading. */
  hold?: Promise<void> | undefined;
  /** The song reaches its end, so MusicKit goes to the next by itself. */
  finishSong(): Promise<void>;
  /** The state changes by itself, such as when the connection is slow. */
  become(state: number): void;
  /** The song that is playing breaks off. */
  breakOff(error: Error): void;
  /** The next song fails to load early, while this one still plays. */
  failToPreload(id: string): void;
}

type Tell = <Name extends keyof MusicKitEvents>(
  name: Name,
  event: MusicKitEvents[Name],
) => void;

/**
 * Stands in for the player in MusicKit. Behaves as it did when billy played a
 * real mix with musickit.js 3.2646.0, and as its code says for the failures.
 */
export function createFakePlayback(tell: Tell) {
  let items: MediaItem[] = [];
  let position = -1;
  let current: MediaItem | undefined;
  let state = playback.none;
  let volume = 1;

  function become(next: number) {
    state = next;
    tell('playbackStateDidChange', { state });
  }

  function setCurrent(item: MediaItem | undefined) {
    current = item;
    tell('nowPlayingItemDidChange', { item });
  }

  async function lookUp(ids: string[]): Promise<MediaItem[]> {
    fake.lookups.push(ids);
    if (fake.holdLookups) await fake.holdLookups;
    if (fake.lookupError) {
      const error = fake.lookupError;
      fake.lookupError = undefined;
      throw error;
    }
    const missing = ids.filter((id) => fake.notFound.includes(id));
    if (missing.length > 0) {
      const data = missing.map((id) => ({ id }));
      throw musicKitError('NOT_FOUND', data);
    }
    return ids.filter((id) => !fake.leftOut.includes(id)).map((id) => ({ id }));
  }

  async function start(index: number) {
    position = index;
    const item = items[index];
    if (!item) return;
    await fake.hold;
    const error = fake.failures[item.id];
    if (error) {
      const { reason = '' } = error as { reason?: string };
      tell('mediaItemStateDidChange', {
        id: item.id,
        state: itemState[reason] ?? 7,
      });
      throw error;
    }
    const isPreview = !fake.canPlayFull || fake.isSubscribed !== true;
    if (!fake.canPlayFull) tell('drmUnsupported', { item });
    item.playbackType = isPreview ? 1 : 3;
    setCurrent(item);
    fake.heard.push(volume > 0 ? item.id : `${item.id} (silent)`);
    // Before it has loaded, and then again once it has.
    become(playback.playing);
    become(playback.waiting);
    become(playback.loading);
    become(playback.playing);
  }

  const instance = {
    shuffleMode: 1,
    repeatMode: 1,
    autoplayEnabled: true,
    get volume() {
      return volume;
    },
    set volume(next) {
      volume = next;
    },
    get playbackState() {
      return state;
    },
    get nowPlayingItem() {
      return current;
    },
    get queue() {
      return { items };
    },
    async hasMusicSubscription() {
      if (fake.isSubscribed instanceof Error) throw fake.isSubscribed;
      return fake.isSubscribed;
    },
    async setQueue({ songs }: { songs: string[] }) {
      const found = await lookUp(songs);
      await instance.stop();
      items = found;
      position = -1;
      if (!found.length) throw musicKitError('CONTENT_UNAVAILABLE');
    },
    async playLater({ songs }: { songs: string[] }) {
      const found = await lookUp(songs);
      items = [...items, ...found];
    },
    async changeToMediaItem(id: string) {
      const index = items.findIndex((item) => item.id === id);
      if (index < 0) throw musicKitError('MEDIA_DESCRIPTOR');
      await start(index);
    },
    async play() {
      if (current && !fake.ignoresPlay) become(playback.playing);
    },
    async pause() {
      if (current) become(playback.paused);
    },
    async stop() {
      if (!current) return;
      setCurrent(undefined);
      become(playback.stopped);
    },
  };

  const fake: FakePlayback = {
    lookups: [],
    heard: [],
    notFound: [],
    leftOut: [],
    failures: {},
    ignoresPlay: false,
    isSubscribed: true,
    canPlayFull: true,
    become,
    async finishSong() {
      setCurrent(undefined);
      become(playback.ended);
      if (position + 1 >= items.length) become(playback.completed);
      // Nobody is told why it failed, only the item's state.
      else await start(position + 1).catch(() => {});
    },
    breakOff(error) {
      tell('mediaPlaybackError', error);
    },
    failToPreload(id) {
      tell('mediaItemStateDidChange', { id, state: 7 });
    },
  };
  return { fake, instance };
}
