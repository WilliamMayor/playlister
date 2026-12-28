import { type MusicFailure, MusicServiceError } from '../errors.ts';
import type { RequestOptions, SignInState } from '../service.ts';
import { hasExpired } from './developerToken.ts';
import { loadMusicKit, type MusicKitInstance } from './musicKit.ts';

export type Params = Record<string, string | number>;

export interface AppleRequest extends RequestOptions {
  params?: Params;
  /** Sent as JSON in a POST. Without it, the request is a GET. */
  body?: unknown;
}

// MusicKit doesn't document these. They are from musickit.js 3.2646.0, where
// 0 means undecided, 2 restricted and 3 authorized.
const UNAVAILABLE = -1;
const DENIED = 1;

/** MusicKit fills in her country. */
export const CATALOG = '/v1/catalog/{{storefrontId}}';

export const LIBRARY_PLAYLISTS = '/v1/me/library/playlists';

/**
 * The HTTP status that made a request fail, or undefined if there was no
 * response. MusicKit throws an error whose `data` is the fetch Response.
 */
export function statusOf(error: unknown): number | undefined {
  const cause = error instanceof MusicServiceError ? error.cause : error;
  return responseOf(cause)?.status;
}

function responseOf(error: unknown): Partial<Response> | undefined {
  return (error as { data?: Partial<Response> } | undefined)?.data;
}

export type Session = ReturnType<typeof createSession>;

const isPersonal = (path: string) => path.startsWith('/v1/me/');

/**
 * Owns the MusicKit instance: loading it, signing in and out, and turning what
 * goes wrong into a MusicServiceError.
 *
 * Which status means what:
 * https://developer.apple.com/documentation/applemusicapi/http-status-codes
 * https://developer.apple.com/documentation/applemusicapi/handling-requests-and-responses
 */
export function createSession(developerToken: string) {
  const listeners = new Set<() => void>();
  let state: SignInState = 'checking';
  let loading: Promise<MusicKitInstance> | undefined;
  let music: MusicKitInstance | undefined;
  /** The last thing MusicKit said about a sign-in, before it reset itself. */
  let lastStatus = 0;
  let currentAttempt: symbol | undefined;

  function setState(next: SignInState) {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  }

  function updateState() {
    // MusicKit says she is signed in before signIn() has checked that she can
    // use the service.
    if (currentAttempt) return;
    setState(music?.isAuthorized ? 'signed-in' : 'signed-out');
  }

  function checkToken() {
    if (hasExpired(developerToken)) {
      throw new MusicServiceError({ kind: 'token-expired' });
    }
  }

  function load(): Promise<MusicKitInstance> {
    loading ??= loadMusicKit(developerToken).then(
      (loaded) => {
        music = loaded;
        loaded.addEventListener(
          'authorizationStatusDidChange',
          ({ authorizationStatus }) => {
            if (authorizationStatus !== 0) lastStatus = authorizationStatus;
            updateState();
          },
        );
        updateState();
        return loaded;
      },
      (error) => {
        loading = undefined; // So that the next call tries again.
        updateState();
        throw error;
      },
    );
    return loading;
  }

  async function connect(): Promise<MusicKitInstance> {
    try {
      checkToken();
    } catch (error) {
      updateState();
      throw error;
    }
    return music ?? load();
  }

  /** Failures that mean the same wherever they happen. */
  function explain(error: unknown): MusicFailure {
    if (error instanceof MusicServiceError) return error.failure;
    if (error instanceof TypeError) return { kind: 'offline' };
    const status = statusOf(error);
    if (status === 401) return { kind: 'token-expired' };
    if (status !== 429) return { kind: 'unknown' };
    // Only readable if Apple exposes the header to other sites.
    const wait = Number(responseOf(error)?.headers?.get('Retry-After'));
    return wait > 0
      ? { kind: 'rate-limited', retryAfterSeconds: wait }
      : { kind: 'rate-limited' };
  }

  /** What stops a request that needs only the developer token, if anything. */
  async function findGeneralFailure(
    kit: MusicKitInstance,
  ): Promise<MusicFailure | undefined> {
    try {
      await kit.api.music('/v1/storefronts/us');
      return undefined;
    } catch (error) {
      return explain(error);
    }
  }

  /**
   * For her own data, Apple answers 401 both for a bad developer token and for
   * having no subscription. A request that needs only the token settles which.
   */
  async function explainRefusal(kit: MusicKitInstance): Promise<MusicFailure> {
    return (await findGeneralFailure(kit)) ?? { kind: 'no-subscription' };
  }

  /**
   * Call when Apple has turned down her sign-in. MusicKit keeps it, and
   * authorize() does nothing while it has one, so she could never sign in again.
   */
  async function forgetSignIn() {
    if (music?.isAuthorized) await music.unauthorize();
  }

  async function explainRequest(
    error: unknown,
    path: string,
    wasSignedIn: boolean,
    kit: MusicKitInstance,
  ): Promise<MusicFailure> {
    const status = statusOf(error);
    if (status === 401 && isPersonal(path)) return explainRefusal(kit);
    if (status === 403 && wasSignedIn) {
      await forgetSignIn();
      return { kind: 'signed-out' };
    }
    return explain(error);
  }

  async function request(
    path: string,
    { params, body, signal }: AppleRequest = {},
  ): Promise<unknown> {
    signal?.throwIfAborted();
    const kit = await connect();
    signal?.throwIfAborted();
    const wasSignedIn = kit.isAuthorized;
    if (isPersonal(path) && !wasSignedIn) {
      throw new MusicServiceError({ kind: 'signed-out' });
    }
    const fetchOptions: RequestInit = { signal };
    if (body !== undefined) {
      fetchOptions.method = 'POST';
      fetchOptions.headers = { 'Content-Type': 'application/json' };
      fetchOptions.body = JSON.stringify(body);
    }
    try {
      const { data } = await kit.api.music(path, params, { fetchOptions });
      return data;
    } catch (cause) {
      signal?.throwIfAborted();
      const failure = await explainRequest(cause, path, wasSignedIn, kit);
      throw new MusicServiceError(failure, { cause });
    }
  }

  /** authorize() gives the same error for everything, so look at the rest. */
  async function explainSignIn(
    kit: MusicKitInstance,
    error?: unknown,
  ): Promise<MusicFailure> {
    if (lastStatus === UNAVAILABLE) return { kind: 'no-subscription' };
    if (lastStatus === DENIED) return { kind: 'sign-in-cancelled' };
    if (lastStatus === 0) {
      // She closed the window. The browser's word on being offline is only a
      // hint, as some say so when they aren't, but it can explain why.
      return navigator.onLine === false
        ? { kind: 'offline' }
        : { kind: 'sign-in-cancelled' };
    }
    // She did sign in, but MusicKit then couldn't read her account. It doesn't
    // say why, so a brief fault at Apple must not be blamed on her account.
    if (error instanceof TypeError) return { kind: 'offline' };
    return (await findGeneralFailure(kit)) ?? { kind: 'unknown' };
  }

  /** Some accounts can sign in and still not use Apple Music. */
  async function checkSubscription(
    kit: MusicKitInstance,
    isNewSignIn: boolean,
  ) {
    try {
      await kit.api.music(LIBRARY_PLAYLISTS, { limit: 1 });
    } catch (cause) {
      const status = statusOf(cause);
      // Anything else isn't about her account, and later calls will report it.
      if (status !== 401 && status !== 403) return;
      // authorize() accepts a stored sign-in without checking it, so a 403 may
      // only mean that it has expired.
      const failure: MusicFailure =
        status === 403 && !isNewSignIn
          ? { kind: 'signed-out' }
          : await explainRefusal(kit);
      await kit.unauthorize();
      throw new MusicServiceError(failure, { cause });
    }
  }

  async function signIn(): Promise<void> {
    checkToken();
    // No waiting if it has loaded: the window must open during the click.
    const kit = music ?? (await load());
    const isNewSignIn = !kit.isAuthorized;
    const attempt = Symbol('sign-in');
    currentAttempt = attempt;
    try {
      lastStatus = 0;
      let cause: unknown;
      try {
        await kit.authorize();
      } catch (error) {
        cause = error;
      }
      if (!kit.isAuthorized) {
        throw new MusicServiceError(await explainSignIn(kit, cause), { cause });
      }
      await checkSubscription(kit, isNewSignIn);
    } finally {
      // If the window was blocked, MusicKit never answers. A newer attempt must
      // not have to wait for that one.
      if (currentAttempt === attempt) {
        currentAttempt = undefined;
        updateState();
      }
    }
  }

  connect().catch(() => {}); // Reported by whichever call comes next.

  return {
    request,
    connect,
    explain,
    findGeneralFailure,
    forgetSignIn,
    signIn,
    async signOut() {
      await (music ?? (await connect())).unauthorize();
    },
    getState: () => state,
    onStateChange(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
