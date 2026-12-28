import { MusicServiceError } from '../errors.ts';

// Loads MusicKit on the Web v3, following "Get Started" in
// https://js-cdn.music.apple.com/musickit/v3/docs/index.html
const SCRIPT_URL = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';

export interface MediaItem {
  id: string;
  /** 1 for a preview. Missing until it is about to play. */
  playbackType?: number;
}

/** The parts of the events this app uses. */
export interface MusicKitEvents {
  authorizationStatusDidChange: { authorizationStatus: number };
  playbackStateDidChange: unknown;
  nowPlayingItemDidChange: { item?: MediaItem | undefined };
  /** For any song in the queue, such as the next one being got ready. */
  mediaItemStateDidChange: { id: string; state: number };
  mediaPlaybackError: unknown;
  /** Comes before the preview that it then plays. */
  drmUnsupported: unknown;
}

/** The parts of a MusicKit instance this app uses. */
export interface MusicKitInstance {
  /** True for any stored sign-in, even one Apple no longer accepts. */
  readonly isAuthorized: boolean;
  authorize(): Promise<unknown>;
  unauthorize(): Promise<unknown>;
  addEventListener<Name extends keyof MusicKitEvents>(
    name: Name,
    listener: (event: MusicKitEvents[Name]) => void,
  ): void;
  /** Replaced whenever the sign-in changes, so don't keep a reference to it. */
  readonly api: {
    /** Sends the tokens as headers. Resolves with the parsed body in `data`. */
    music(
      path: string,
      queryParameters?: Record<string, string | number>,
      options?: { fetchOptions?: RequestInit },
    ): Promise<{ data?: unknown }>;
  };

  shuffleMode: number;
  repeatMode: number;
  autoplayEnabled: boolean;
  /** From 0 to 1. */
  volume: number;
  readonly playbackState: number;
  readonly nowPlayingItem?: MediaItem | undefined;
  readonly queue: { readonly items: readonly MediaItem[] };
  hasMusicSubscription(): Promise<boolean>;
  /** Looks the songs up, then stops what is playing. */
  setQueue(options: { songs: string[] }): Promise<unknown>;
  /** Adds to the end of the queue. */
  playLater(options: { songs: string[] }): Promise<unknown>;
  /** Of the ways to start a song, only this one says why it failed. */
  changeToMediaItem(id: string): Promise<unknown>;
  play(): Promise<unknown>;
  pause(): Promise<unknown>;
  stop(): Promise<unknown>;
}

interface MusicKitGlobal {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
    /** Without this, MusicKit covers the page with an error window of its own. */
    suppressErrorDialog: boolean;
  }): Promise<MusicKitInstance>;
}

const getGlobal = () => (globalThis as { MusicKit?: MusicKitGlobal }).MusicKit;

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    // MusicKit isn't ready when its script finishes, only at this event.
    document.addEventListener('musickitloaded', () => resolve(), {
      once: true,
    });
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.addEventListener('error', () => {
      script.remove();
      reject(new MusicServiceError({ kind: 'offline' }));
    });
    document.head.append(script);
  });
}

export async function loadMusicKit(
  developerToken: string,
): Promise<MusicKitInstance> {
  if (!getGlobal()) await loadScript();
  try {
    const musicKit = getGlobal();
    if (!musicKit) throw new Error('MusicKit loaded without its global.');
    return await musicKit.configure({
      developerToken,
      app: { name: 'Playlister', build: '1' },
      suppressErrorDialog: true,
    });
  } catch (cause) {
    throw new MusicServiceError({ kind: 'unknown' }, { cause });
  }
}
