import { vi } from 'vitest';
import { createFakePlayback, type FakePlayback } from './fakePlayback.ts';
import type { MusicKitEvents, MusicKitInstance } from './musicKit.ts';

export interface FakeRequest {
  method: string;
  path: string;
  params: Record<string, unknown>;
  // biome-ignore lint/suspicious/noExplicitAny: whatever JSON was sent
  body: any;
}

/** A developer token with these claims, and no real signature. */
export function makeToken(claims: unknown): string {
  const encoded = btoa(JSON.stringify(claims));
  return `header.${encoded.replaceAll('+', '-').replaceAll('/', '_')}.signature`;
}

/**
 * What MusicKit throws for a refused request: an MKError with the fetch
 * Response in `data`, seen in musickit.js 3.2646.0.
 */
export function httpError(status: number, headers?: HeadersInit): Error {
  return Object.assign(new Error(String(status)), {
    isMKError: true,
    data: new Response(null, { status, headers }),
  });
}

/** What fetch throws when there is no connection. */
export const connectionLost = () => new TypeError('Failed to fetch');

export interface FakeMusicKit {
  readonly instance: MusicKitInstance;
  readonly requests: FakeRequest[];
  readonly playback: FakePlayback;
  /** Answers a request, or throws. Replace it in each test. */
  respond: (request: FakeRequest) => unknown;
  /** What the person does in Apple's sign-in window. */
  signInWindow: 'accept' | 'close' | 'decline' | 'unavailable';
  /** Thrown when MusicKit fetches her country after she signs in. */
  afterSignIn?: unknown;
}

/**
 * Stands in for Apple's script and its API. Behaves as musickit.js 3.2646.0
 * does, including the parts its documentation leaves out.
 */
export function createFakeMusicKit({ signedIn = true } = {}): FakeMusicKit {
  const listeners: {
    [Name in keyof MusicKitEvents]?: ((event: MusicKitEvents[Name]) => void)[];
  } = {};
  const requests: FakeRequest[] = [];
  let status = signedIn ? 3 : 0;

  function tell<Name extends keyof MusicKitEvents>(
    name: Name,
    event: MusicKitEvents[Name],
  ) {
    for (const listener of listeners[name] ?? []) listener(event);
  }

  function setStatus(next: number) {
    status = next;
    tell('authorizationStatusDidChange', { authorizationStatus: next });
  }

  const player = createFakePlayback(tell);
  // Copied as they are, because some are getters.
  const withPlayer = <T extends object>(rest: T) =>
    Object.defineProperties(
      rest,
      Object.getOwnPropertyDescriptors(player.instance),
    ) as T & typeof player.instance;

  const fake: FakeMusicKit = {
    requests,
    playback: player.fake,
    respond: (request) => {
      throw new Error(`Unexpected request: ${request.method} ${request.path}`);
    },
    signInWindow: 'accept',
    instance: withPlayer({
      get isAuthorized() {
        return status > 1;
      },
      authorize: vi.fn(async () => {
        // The real one trusts any sign-in it has stored, even an expired one.
        if (status > 1) return 'user-token';
        const refused = { close: 0, decline: 1, unavailable: -1 };
        if (fake.signInWindow !== 'accept') {
          setStatus(refused[fake.signInWindow]);
          setStatus(0);
          throw Object.assign(new Error('Unauthorized'), {
            errorCode: 'AUTHORIZATION_ERROR',
          });
        }
        setStatus(3);
        if (fake.afterSignIn) {
          setStatus(0);
          throw fake.afterSignIn;
        }
        return 'user-token';
      }),
      unauthorize: vi.fn(async () => setStatus(0)),
      addEventListener<Name extends keyof MusicKitEvents>(
        name: Name,
        listener: (event: MusicKitEvents[Name]) => void,
      ) {
        const others: ((event: MusicKitEvents[Name]) => void)[] =
          listeners[name] ?? [];
        Object.assign(listeners, { [name]: [...others, listener] });
      },
      api: {
        async music(
          path: string,
          params: Record<string, string | number> = {},
          options: { fetchOptions?: RequestInit } = {},
        ) {
          const { method = 'GET', body, signal } = options.fetchOptions ?? {};
          signal?.throwIfAborted();
          const request = {
            method,
            path,
            params,
            body: body && JSON.parse(String(body)),
          };
          requests.push(request);
          const data = await fake.respond(request);
          signal?.throwIfAborted();
          return { data };
        },
      },
    }),
  };
  return fake;
}
