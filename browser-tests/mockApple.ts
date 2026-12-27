import type { Page } from '@playwright/test';

/** Serves dist-apple/, which has a made-up token so that it uses Apple Music. */
export const APPLE_PORT = 4174;
export const appleUrl = `http://localhost:${APPLE_PORT}/playlister/`;

/** JSON to reply with, or an HTTP status for Apple refusing. */
type Reply = object | number;

export interface MockApple {
  /** Answers an API call. `path` includes the query. Replace it in each test. */
  respond: (path: string) => Reply | Promise<Reply>;
}

/**
 * Stands in for Apple's MusicKit script, with someone signed in. As the real
 * one does, it throws an error with the response in `data` when refused.
 */
const musicKit = `
  window.MusicKit = {
    configure: async () => ({
      isAuthorized: true,
      authorize: async () => 'user-token',
      unauthorize: async () => {},
      addEventListener() {},
      api: {
        async music(path, params = {}, { fetchOptions } = {}) {
          const url = new URL(path, 'https://api.music.apple.com');
          for (const [name, value] of Object.entries(params)) {
            url.searchParams.set(name, value);
          }
          const response = await fetch(url, fetchOptions);
          if (!response.ok) {
            throw Object.assign(new Error('refused'), { data: response });
          }
          return { data: await response.json() };
        },
      },
    }),
  };
  document.dispatchEvent(new Event('musickitloaded'));
`;

export async function mockApple(page: Page): Promise<MockApple> {
  const mock: MockApple = { respond: () => 404 };
  await page.route('https://js-cdn.music.apple.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: musicKit }),
  );
  await page.route('https://api.music.apple.com/**', async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const reply = await mock.respond(pathname + search);
    const headers = { 'access-control-allow-origin': '*' };
    await route
      .fulfill(
        typeof reply === 'number'
          ? { status: reply, headers }
          : { headers, json: reply },
      )
      .catch(() => {}); // The request may have been aborted meanwhile.
  });
  return mock;
}
