import type { Mix } from '../mix/mix.ts';
import type { MusicFailure } from '../music/errors.ts';
import type { MusicService, PlayerEvent } from '../music/service.ts';
import type { Song } from '../music/types.ts';
import { createStore, type ReadableStore } from '../store.ts';
import { failureFrom } from '../ui/failureWords.ts';

/** Only one shows at a time, and the newest wins. */
export type PlayerMessage =
  /** Since she last dismissed this. */
  | { kind: 'skipped'; titles: readonly string[] }
  /** The browser wants another press. */
  | { kind: 'blocked' }
  /** It stopped while the phone was locked, or she was in another app. */
  | { kind: 'away' }
  /** These take the place of the controls. */
  | { kind: 'none-playable' }
  | { kind: 'failed'; failure: MusicFailure };

export interface PlayerState {
  /** The mix, in the order shown. */
  songs: readonly Song[];
  /** The IDs of songs to pass over, unless she presses one. */
  off: ReadonlySet<string>;
  /** The song she is on. */
  current: Song | undefined;
  /** `stopped` only without a song. */
  status: 'stopped' | 'loading' | 'playing' | 'paused';
  /** The IDs of songs found not to play. They stay in the mix. */
  unplayable: ReadonlySet<string>;
  message: PlayerMessage | undefined;
}

export interface PlayerStore extends ReadableStore<PlayerState> {
  /** Plays a song and then those after it, or pauses it, or carries on. */
  press(song: Song): void;
  /** The main button: the same for the song she is on, or else the first on. */
  toggle(): void;
  /** To the next song that is on and can be played, or with -1 the one before. */
  skip(step: 1 | -1): void;
  canSkip(step: 1 | -1): boolean;
  pause(): void;
  /** Plays the song that failed. */
  retry(): void;
  dismiss(): void;
  /**
   * Call before she signs out, so that she isn't asked to sign in again, and
   * with false if that fails.
   */
  setSigningOut(isSigningOut: boolean): void;
  /** Adds that the music stopped, if a new order has just stopped it. */
  tellStopped(words: string): string;
  /** Call when the page is hidden, and when it is back. */
  setVisible(isVisible: boolean): void;
  /** Call when other stores take over. Stops the music. */
  close(): void;
}

interface PlayerOptions {
  announce(text: string): void;
  isAppleMobile: boolean;
  isOnline(): boolean;
}

const ANNOUNCE_MS = 2_000;
const OFFLINE_MS = 15_000;
const GIVE_UP_MS = 30_000;

type PlayedMix = Pick<Mix, 'songs' | 'off' | 'hers'>;
const noSongs: PlayedMix = { songs: [], off: new Set(), hers: [] };

/**
 * Plays the mix. A new order always stops it, so that sound and list agree.
 * Turning a song on or off, or mixing in new songs, only changes what comes
 * next, unless that takes out the song she is on.
 */
export function createPlayerStore(
  service: Pick<
    MusicService,
    'player' | 'getSignInState' | 'onSignInStateChange'
  >,
  mix: ReadableStore<{ mix: PlayedMix | undefined }>,
  { announce, isAppleMobile, isOnline }: PlayerOptions,
): PlayerStore {
  const { player } = service;
  const store = createStore<PlayerState>(startOf(mix.get().mix ?? noSongs));
  /** Only a new order of these counts as a new order. */
  let hers = (mix.get().mix ?? noSongs).hers;
  /** Changes with each song she asks for, so that older ones can tell. */
  let attempt: symbol | undefined;
  /** The service has this song, so it can carry on from the same point. */
  let isLoaded = false;
  /** Titles, since she last dismissed them. */
  let skipped: string[] = [];
  let hasJustStopped = false;
  let isSigningOut = false;
  let isVisible = true;
  /** The song followed another by itself while she couldn't see the page. */
  let isUnseen = false;
  let timers: ReturnType<typeof setTimeout>[] = [];

  const show = (changes: Partial<PlayerState>) =>
    store.set({ ...store.get(), ...changes });
  const indexOf = (id: string | undefined) =>
    store.get().songs.findIndex((song) => song.id === id);
  const currentIndex = () => indexOf(store.get().current?.id);
  const isOn = ({ id }: Song) => !store.get().off.has(id);
  const isActive = () =>
    store.get().status === 'loading' || store.get().status === 'playing';

  /** Anything else is out of date once she does something. */
  function keepSkipped(): PlayerMessage | undefined {
    const { message } = store.get();
    return message?.kind === 'skipped' ? message : undefined;
  }

  function stopWaiting() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  }

  function wait(song: Song, isAskedFor: boolean) {
    stopWaiting();
    timers = [
      setTimeout(() => {
        if (isAskedFor) announce(`Loading ${song.title}…`);
      }, ANNOUNCE_MS),
      setTimeout(() => {
        if (!isOnline()) fail(song, { kind: 'offline' });
      }, OFFLINE_MS),
      setTimeout(
        () => fail(song, { kind: isOnline() ? 'unknown' : 'offline' }),
        GIVE_UP_MS,
      ),
    ];
  }

  /** Stops the sound, and forgets any song that was about to play. */
  function silence() {
    attempt = undefined;
    isLoaded = false;
    stopWaiting();
    player.stop();
  }

  function fail(song: Song, failure: MusicFailure) {
    silence();
    const isAway =
      isAppleMobile &&
      isUnseen &&
      (failure.kind === 'playback-blocked' || failure.kind === 'unknown');
    show({
      current: song,
      status: 'paused',
      message: isSigningOut
        ? undefined
        : isAway
          ? { kind: 'away' }
          : failure.kind === 'playback-blocked'
            ? { kind: 'blocked' }
            : { kind: 'failed', failure },
    });
  }

  function noteUnplayable(songs: readonly Song[]) {
    const { unplayable } = store.get();
    const found = songs.filter(({ id }) => !unplayable.has(id));
    if (found.length === 0) return;
    skipped = [...skipped, ...found.map(({ title }) => title)];
    show({
      unplayable: new Set([...unplayable, ...found.map(({ id }) => id)]),
      message: { kind: 'skipped', titles: skipped },
    });
  }

  function finish() {
    silence();
    const { songs, unplayable } = store.get();
    show({ current: undefined, status: 'stopped' });
    if (songs.every(({ id }) => unplayable.has(id))) {
      show({ message: { kind: 'none-playable' } });
    } else {
      announce('That’s the end of the mix.');
    }
  }

  /** Plays the song at `from`, or the nearest that can be, going by `step`. */
  async function start(from: number, step: 1 | -1 = 1) {
    const mine = Symbol('attempt');
    attempt = mine;
    hasJustStopped = false;
    isLoaded = false;
    isUnseen = false;
    const { songs: asked, current: before } = store.get();
    show({ message: keepSkipped() });
    let index = from;
    // New songs can come and go while one is loading, so this finds its place.
    for (
      let song = asked[from];
      song;
      index = indexOf(song.id) + step, song = store.get().songs[index]
    ) {
      if (store.get().unplayable.has(song.id)) continue;
      // Only the one she asked for plays while it is off.
      if (song !== asked[from] && !isOn(song)) continue;
      show({ current: song, status: 'loading' });
      wait(song, true);
      try {
        // No waiting before this: the browser must see that it was a press.
        await player.play(store.get().songs.slice(index));
        if (attempt !== mine) return;
        attempt = undefined;
        isLoaded = true;
        stopWaiting();
        show({ status: 'playing' });
        return;
      } catch (error) {
        if (attempt !== mine) return;
        const failure = failureFrom(error);
        if (failure.kind !== 'unplayable') {
          fail(song, failure);
          return;
        }
        noteUnplayable([song]);
      }
    }
    const home = indexOf(before?.id);
    if (step === -1 && before && !store.get().unplayable.has(before.id)) {
      await start(home);
    } else finish();
  }

  async function resume() {
    const { current } = store.get();
    if (!current) return;
    if (!isLoaded) {
      await start(currentIndex());
      return;
    }
    show({ status: 'loading', message: keepSkipped() });
    wait(current, false);
    const mine = Symbol('attempt');
    attempt = mine;
    try {
      await player.resume();
      if (attempt !== mine) return;
      attempt = undefined;
      stopWaiting();
      show({ status: 'playing' });
    } catch (error) {
      if (attempt !== mine) return;
      const failure = failureFrom(error);
      // Starting it again may work, and otherwise tells why it can't be played.
      if (failure.kind === 'unknown') await start(currentIndex());
      else fail(current, failure);
    }
  }

  function pause() {
    if (!isActive()) return;
    // A song that hasn't started has no place to keep.
    if (isLoaded) {
      attempt = undefined;
      stopWaiting();
      player.pause();
    } else silence();
    show({ status: 'paused' });
  }

  function findNext(step: 1 | -1): number | undefined {
    const { songs, unplayable, status } = store.get();
    if (status === 'stopped') return undefined;
    let index = currentIndex() + step;
    for (let song = songs[index]; song; song = songs[index]) {
      if (isOn(song) && !unplayable.has(song.id)) return index;
      index += step;
    }
    return undefined;
  }

  /** The service went on by itself, passing over what it couldn't play. */
  function follow(event: PlayerEvent) {
    const { songs, current, status } = store.get();
    if (attempt || status === 'stopped') return;
    if (event.state === 'ended') {
      noteUnplayable(songs.slice(currentIndex() + 1).filter(isOn));
      finish();
      return;
    }
    const index = indexOf(event.songId);
    const song = songs[index];
    if (!song) return;
    if (song !== current) {
      noteUnplayable(songs.slice(currentIndex() + 1, index).filter(isOn));
      isLoaded = false;
      isUnseen = !isVisible;
    }
    if (event.state === 'failed') {
      fail(song, event.failure);
      return;
    }
    if (event.state === 'loading') {
      if (status !== 'loading' || song !== current) wait(song, false);
    } else {
      isLoaded = true;
      stopWaiting();
    }
    show({ current: song, status: event.state });
  }

  function followMix() {
    const { songs, off, hers: hersNow } = mix.get().mix ?? noSongs;
    const { songs: before, off: wasOff, status, current } = store.get();
    if (off !== wasOff) player.passOver(off);
    if (songs === before) {
      if (off !== wasOff) show({ off });
      return;
    }
    const isSameOrder = hersNow === hers;
    hers = hersNow;
    const index = songs.findIndex(({ id }) => id === current?.id);
    if (isSameOrder && (!current || index >= 0)) {
      const { message } = store.get();
      show({
        songs,
        off,
        message: message?.kind === 'none-playable' ? undefined : message,
      });
      if (current) player.reorder(songs.slice(index));
      return;
    }
    hasJustStopped = isActive();
    if (status !== 'stopped') silence();
    skipped = [];
    store.set(startOf({ songs, off }));
  }

  function followSignIn() {
    if (service.getSignInState() !== 'signed-out') return;
    // Another account may be able to play them.
    skipped = [];
    show({ unplayable: new Set() });
    const { current } = store.get();
    if (current && isActive()) fail(current, { kind: 'signed-out' });
  }

  player.passOver(store.get().off);
  const stopFollowing = [
    player.onChange(follow),
    mix.subscribe(followMix),
    service.onSignInStateChange(followSignIn),
  ];

  function toggle() {
    if (isActive()) pause();
    else if (store.get().status === 'paused') void resume();
    else {
      const first = store.get().songs.findIndex(isOn);
      if (first >= 0) void start(first);
    }
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    press(song) {
      const { current, unplayable } = store.get();
      if (unplayable.has(song.id)) return;
      if (song.id === current?.id) toggle();
      else void start(indexOf(song.id));
    },
    toggle,
    skip(step) {
      const index = findNext(step);
      if (index === undefined) return;
      if (isActive()) {
        void start(index, step);
        return;
      }
      silence();
      show({ current: store.get().songs[index], message: keepSkipped() });
    },
    canSkip: (step) => findNext(step) !== undefined,
    pause,
    retry() {
      show({ message: undefined });
      void start(currentIndex());
    },
    dismiss() {
      if (store.get().message?.kind === 'skipped') skipped = [];
      show({ message: undefined });
    },
    setSigningOut(next) {
      isSigningOut = next;
    },
    tellStopped(words) {
      if (!hasJustStopped) return words;
      hasJustStopped = false;
      return `${words.replace(/\.$/, '')}. The music has stopped.`;
    },
    setVisible(next) {
      isVisible = next;
      const { current, status } = store.get();
      if (!next || !isAppleMobile || !isUnseen || !current) return;
      // The phone froze the page before this song could start.
      if (status === 'loading') fail(current, { kind: 'unknown' });
      isUnseen = false;
    },
    close() {
      for (const stop of stopFollowing) stop();
      silence();
      store.set(startOf(noSongs));
    },
  };
}

function startOf({
  songs,
  off,
}: Pick<PlayedMix, 'songs' | 'off'>): PlayerState {
  return {
    songs,
    off,
    current: undefined,
    status: 'stopped',
    unplayable: new Set(),
    message: undefined,
  };
}
