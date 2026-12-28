import { type MusicFailure, MusicServiceError } from '../errors.ts';
import type { MusicPlayer, PlayerEvent } from '../service.ts';
import type { MusicKitInstance } from './musicKit.ts';
import type { Session } from './session.ts';

/**
 * MusicKit looks songs up 16 at a time, all at once. For a mix of 209 that was
 * 14 requests, and Apple refused some, which failed them all. So it is only
 * given one request's worth, and more once it nears the end of those.
 */
const BATCH = 16;
const FEW_LEFT = 4;

/** MusicKit says "playing" for a moment before a song has loaded. */
const SETTLE_MS = 100;

// From musickit.js 3.2646.0, which doesn't document them all.
const STATE = { playing: 2, paused: 3, completed: 10 };
const LOADING_STATES = [1, 6, 8, 9]; // Loading, seeking, waiting and stalled.
const FAILED_ITEM_STATES = [5, 6, 7]; // Unavailable, restricted, and the rest.
const PREVIEW = 1;

const kindOf: Record<string, MusicFailure['kind']> = {
  CONTENT_RESTRICTED: 'unplayable',
  CONTENT_UNAVAILABLE: 'unplayable',
  GEO_BLOCK: 'unplayable',
  NOT_FOUND: 'unplayable',
  CONTENT_UNSUPPORTED: 'unsupported-browser',
  DEVICE_LIMIT: 'other-device',
  STREAM_UPSELL: 'no-subscription',
  SUBSCRIPTION_ERROR: 'no-subscription',
  USER_INTERACTION_REQUIRED: 'playback-blocked',
  AUTHORIZATION_ERROR: 'signed-out',
  TOKEN_EXPIRED: 'signed-out',
};

interface PlaybackError {
  name?: string;
  reason?: string;
  data?: unknown;
}

const isUnplayable = (error: unknown) =>
  error instanceof MusicServiceError && error.failure.kind === 'unplayable';

/** Plays through MusicKit, which must never be left to play a preview. */
export function createApplePlayer(session: Session): MusicPlayer {
  const listeners = new Set<(event: PlayerEvent) => void>();
  /** Songs Apple won't put in a queue. */
  const refused = new Set<string>();
  let kit: MusicKitInstance | undefined;
  /** Everything to play, in order. */
  let order: readonly string[] = [];
  /** Changes with each `play` and `stop`, so that older ones can tell. */
  let run: symbol | undefined;
  /** Between asking for a song and hearing it, when MusicKit's news is noise. */
  let isStarting = false;
  /** The song it is on, or was on last. */
  let currentId: string | undefined;
  /** The last song that could be heard. */
  let heardId: string | undefined;
  let isPreview = false;
  let hasNoProtection = false;
  let isExtending = false;
  let settling: ReturnType<typeof setTimeout> | undefined;
  let lastReport = '';
  /** Lookups take turns, or an earlier one could replace a later queue. */
  let lastLookup: Promise<unknown> = Promise.resolve();

  function emit(event: PlayerEvent) {
    for (const listener of listeners) listener(event);
  }

  function silence() {
    // Nothing to do if this fails: whatever comes next will report it.
    kit?.stop().catch(() => {});
  }

  function forget() {
    run = undefined;
    isStarting = false;
    clearTimeout(settling);
    lastReport = '';
  }

  async function explain(error: unknown): Promise<MusicFailure> {
    if (error instanceof MusicServiceError) return error.failure;
    const { name, reason = '', data } = (error ?? {}) as PlaybackError;
    if (name === 'NotAllowedError') return { kind: 'playback-blocked' };
    // MusicKit couldn't read the reply. With a real account, that was a 429.
    if (reason === 'REQUEST_ERROR' && !data) return { kind: 'rate-limited' };
    if (reason === 'NETWORK_ERROR' && !data) return { kind: 'offline' };
    const kind = kindOf[reason];
    if (kind === 'signed-out') {
      await session.forgetSignIn();
      return { kind };
    }
    if (kind) return { kind } as MusicFailure;
    const general = session.explain(error);
    return general.kind === 'unknown' && navigator.onLine === false
      ? { kind: 'offline' }
      : general;
  }

  /** Without a subscription MusicKit would play previews. */
  async function requireSubscription(music: MusicKitInstance) {
    let isSubscribed: boolean;
    try {
      isSubscribed = await music.hasMusicSubscription();
    } catch (cause) {
      // MusicKit signs her out itself if Apple turned her down.
      const failure = music.isAuthorized
        ? ((await session.findGeneralFailure(music)) ?? {
            kind: 'unknown' as const,
          })
        : { kind: 'signed-out' as const };
      throw new MusicServiceError(failure, { cause });
    }
    if (!isSubscribed) throw new MusicServiceError({ kind: 'no-subscription' });
  }

  function lookUp(action: () => Promise<unknown>): Promise<unknown> {
    const mine = lastLookup.then(action);
    lastLookup = mine.catch(() => {});
    return mine;
  }

  const queuedIds = (music: MusicKitInstance) =>
    music.queue.items.map(({ id }) => id);

  /** Remembers the songs that made a lookup fail. False if it wasn't songs. */
  function noteNotFound(error: unknown): boolean {
    const { reason, data } = (error ?? {}) as PlaybackError;
    if (reason !== 'NOT_FOUND' || !Array.isArray(data) || !data.length) {
      return false;
    }
    for (const { id } of data as { id: string }[]) refused.add(id);
    return true;
  }

  /** The queue leaves songs out without saying so. */
  function noteLeftOut(music: MusicKitInstance, asked: readonly string[]) {
    const queued = new Set(queuedIds(music));
    for (const id of asked) if (!queued.has(id)) refused.add(id);
  }

  function isQueued(music: MusicKitInstance, rest: readonly string[]) {
    const queued = queuedIds(music);
    const start = queued.indexOf(rest[0] ?? '');
    const wanted = rest.filter((id) => !refused.has(id));
    return (
      start >= 0 &&
      queued.slice(start).every((id, index) => id === wanted[index])
    );
  }

  /** Puts these songs in the queue, or as many as one lookup can. */
  async function fillQueue(
    music: MusicKitInstance,
    rest: readonly string[],
    mine: symbol,
  ) {
    const [first = ''] = rest;
    while (run === mine && !refused.has(first)) {
      const batch = rest.filter((id) => !refused.has(id)).slice(0, BATCH);
      try {
        await lookUp(async () => {
          if (run !== mine) return;
          music.shuffleMode = 0;
          music.repeatMode = 0;
          music.autoplayEnabled = false;
          await music.setQueue({ songs: batch });
          noteLeftOut(music, batch);
        });
        return;
      } catch (error) {
        if (noteNotFound(error)) continue;
        if ((error as PlaybackError).reason !== 'CONTENT_UNAVAILABLE') {
          throw error;
        }
        for (const id of batch) refused.add(id);
      }
    }
  }

  /** Starts the first of these. Resolves early if something else took over. */
  async function begin(rest: readonly string[], mine: symbol) {
    const [first = ''] = rest;
    isStarting = true;
    try {
      const music = await session.connect();
      if (run !== mine) return;
      listenTo(music);
      if (!music.isAuthorized) {
        throw new MusicServiceError({ kind: 'signed-out' });
      }
      // Not waited for yet: iPhones want MusicKit to act during the press.
      const subscription = requireSubscription(music);
      subscription.catch(() => {});
      if (!isQueued(music, rest)) await fillQueue(music, rest, mine);
      await subscription;
      if (run !== mine) return;
      if (refused.has(first)) {
        throw new MusicServiceError({ kind: 'unplayable' });
      }
      isPreview = false;
      music.volume = 1;
      await music.changeToMediaItem(first);
      if (run !== mine) {
        // Stopped too late to keep it from starting.
        if (!run) silence();
        return;
      }
      if (isPreview) throw await whyOnlyPreview(music);
      currentId = first;
      heardId = first;
    } catch (cause) {
      if (run !== mine) return;
      const failure = await explain(cause);
      if (run !== mine) return;
      throw new MusicServiceError(failure, { cause });
    } finally {
      if (run === mine) isStarting = false;
    }
  }

  async function whyOnlyPreview(music: MusicKitInstance): Promise<unknown> {
    if (hasNoProtection) {
      return new MusicServiceError({ kind: 'unsupported-browser' });
    }
    if (!music.isAuthorized) {
      return new MusicServiceError({ kind: 'signed-out' });
    }
    return requireSubscription(music).then(
      () => new MusicServiceError({ kind: 'unknown' }),
      (error) => error,
    );
  }

  function fail(songId: string, failure: MusicFailure) {
    forget();
    silence();
    emit({ state: 'failed', songId, failure });
  }

  /** Goes on without being asked, passing over songs that can't be played. */
  async function carryOn(rest: readonly string[]) {
    const mine = Symbol('carry on');
    run = mine;
    for (const [index, id] of rest.entries()) {
      try {
        await begin(rest.slice(index), mine);
        if (run === mine) {
          report();
          void extend();
        }
        return;
      } catch (error) {
        if (run !== mine) return;
        if (!isUnplayable(error)) {
          fail(id, (error as MusicServiceError).failure);
          return;
        }
      }
    }
    if (run !== mine) return;
    forget();
    silence();
    emit({ state: 'ended' });
  }

  const after = (id: string | undefined) =>
    order.slice(order.indexOf(id ?? '') + 1);

  function tell(state: 'loading' | 'playing' | 'paused', songId: string) {
    const news = `${state} ${songId}`;
    if (news === lastReport) return;
    lastReport = news;
    emit({ state, songId });
  }

  /** Tells what MusicKit is doing now, if that is news. */
  function report() {
    if (!kit || !run || isStarting) return;
    const songId = kit.nowPlayingItem?.id;
    if (!songId) return;
    const { playbackState } = kit;
    const state =
      playbackState === STATE.playing
        ? 'playing'
        : playbackState === STATE.paused
          ? 'paused'
          : LOADING_STATES.includes(playbackState)
            ? 'loading'
            : undefined;
    if (!state) return;
    if (state === 'playing') heardId = songId;
    tell(state, songId);
  }

  function reportSoon() {
    clearTimeout(settling);
    settling = setTimeout(report, SETTLE_MS);
  }

  /** MusicKit only gives a reason to whoever asks for the song themselves. */
  function recover(error?: unknown) {
    if (!kit || !run || isStarting) return;
    const songId = kit.nowPlayingItem?.id;
    if (songId && songId === heardId) {
      const mine = run;
      void explain(error).then((failure) => {
        if (run === mine) fail(songId, failure);
      });
      return;
    }
    const next = songId ? order.slice(order.indexOf(songId)) : after(currentId);
    void carryOn(next);
  }

  async function extend() {
    if (!kit || !run || isExtending) return;
    const music = kit;
    const mine = run;
    const queued = queuedIds(music);
    const left = queued.length - 1 - queued.indexOf(currentId ?? '');
    const batch = after(queued.at(-1))
      .filter((id) => !refused.has(id))
      .slice(0, BATCH);
    if (left > FEW_LEFT || !batch.length) return;
    isExtending = true;
    try {
      await lookUp(async () => {
        if (run !== mine) return;
        await music.playLater({ songs: batch });
        noteLeftOut(music, batch);
      });
    } catch (error) {
      // The next song tries again, and running out looks them up afresh.
      noteNotFound(error);
    } finally {
      isExtending = false;
    }
  }

  function guardAgainstPreview() {
    if (!kit || !run) return;
    isPreview = true;
    // It hasn't started yet, but it will, even after a stop.
    kit.volume = 0;
    if (isStarting) return;
    const music = kit;
    const mine = run;
    const songId = music.nowPlayingItem?.id ?? after(currentId)[0] ?? '';
    void whyOnlyPreview(music)
      .then(explain)
      .then((failure) => {
        if (run === mine) fail(songId, failure);
      });
  }

  function listenTo(music: MusicKitInstance) {
    if (kit) return;
    kit = music;
    music.addEventListener('drmUnsupported', () => {
      hasNoProtection = true;
      guardAgainstPreview();
    });
    music.addEventListener('nowPlayingItemDidChange', ({ item }) => {
      if (!item || !run) return;
      if (item.playbackType === PREVIEW) guardAgainstPreview();
      if (isStarting || !order.includes(item.id)) return;
      currentId = item.id;
      // At once: a song never told of would seem to have been passed over.
      tell('loading', item.id);
      void extend();
    });
    music.addEventListener('playbackStateDidChange', () => {
      if (!run) {
        if (music.playbackState === STATE.playing) silence();
        return;
      }
      if (isStarting) return;
      if (music.playbackState === STATE.completed) {
        void carryOn(after(currentId));
        return;
      }
      reportSoon();
    });
    music.addEventListener('mediaItemStateDidChange', ({ id, state }) => {
      if (!FAILED_ITEM_STATES.includes(state)) return;
      // Otherwise it is one being got ready, while another plays.
      const playing = music.nowPlayingItem?.id;
      if (playing === undefined || playing === id) recover();
    });
    music.addEventListener('mediaPlaybackError', recover);
  }

  return {
    async play(songs) {
      forget();
      const mine = Symbol('play');
      run = mine;
      order = songs.map(({ id }) => id);
      try {
        await begin(order, mine);
      } catch (error) {
        forget();
        silence();
        throw error;
      }
      if (run !== mine) return;
      report();
      void extend();
    },
    pause() {
      kit?.pause().catch(() => {});
    },
    async resume() {
      try {
        await kit?.play();
      } catch (cause) {
        throw new MusicServiceError(await explain(cause), { cause });
      }
    },
    stop() {
      forget();
      order = [];
      silence();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
