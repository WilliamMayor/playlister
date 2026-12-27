import { MusicServiceError } from '../errors.ts';

// Loads MusicKit on the Web v3, following "Get Started" in
// https://js-cdn.music.apple.com/musickit/v3/docs/index.html
const SCRIPT_URL = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';

/** The parts of a MusicKit instance this app uses. */
export interface MusicKitInstance {
  /** True for any stored sign-in, even one Apple no longer accepts. */
  readonly isAuthorized: boolean;
  authorize(): Promise<unknown>;
  unauthorize(): Promise<unknown>;
  addEventListener(
    name: 'authorizationStatusDidChange',
    listener: (event: { authorizationStatus: number }) => void,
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
}

interface MusicKitGlobal {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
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
    });
  } catch (cause) {
    throw new MusicServiceError({ kind: 'unknown' }, { cause });
  }
}
