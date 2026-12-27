import { vi } from 'vitest';
import type { MusicKitInstance } from './musicKit.ts';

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
  const listeners = new Set<(event: { authorizationStatus: number }) => void>();
  const requests: FakeRequest[] = [];
  let status = signedIn ? 3 : 0;

  function setStatus(next: number) {
    status = next;
    for (const listener of listeners) listener({ authorizationStatus: next });
  }

  const fake: FakeMusicKit = {
    requests,
    respond: (request) => {
      throw new Error(`Unexpected request: ${request.method} ${request.path}`);
    },
    signInWindow: 'accept',
    instance: {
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
      addEventListener(_name, listener) {
        listeners.add(listener);
      },
      api: {
        async music(path, params = {}, options = {}) {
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
    },
  };
  return fake;
}
