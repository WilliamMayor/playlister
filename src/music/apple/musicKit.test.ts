import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadMusicKit } from './musicKit.ts';

const instance = { isAuthorized: false };
let page: EventTarget;
let scripts: (EventTarget & { src?: string; remove: () => void })[];

function finishLoading(
  configure = vi.fn(async (_options: unknown) => instance),
) {
  vi.stubGlobal('MusicKit', { configure });
  page.dispatchEvent(new Event('musickitloaded'));
  return configure;
}

beforeEach(() => {
  scripts = [];
  page = Object.assign(new EventTarget(), {
    createElement: () =>
      Object.assign(new EventTarget(), {
        remove() {
          scripts = scripts.filter((script) => script !== this);
        },
      }),
    head: { append: (script: (typeof scripts)[0]) => scripts.push(script) },
  });
  vi.stubGlobal('document', page);
});
afterEach(() => vi.unstubAllGlobals());

it("loads Apple's script and configures it with the token", async () => {
  const loading = loadMusicKit('dev-token');
  expect(scripts.map(({ src }) => src)).toEqual([
    'https://js-cdn.music.apple.com/musickit/v3/musickit.js',
  ]);
  const configure = finishLoading();

  await expect(loading).resolves.toBe(instance);
  expect(configure).toHaveBeenCalledWith(
    expect.objectContaining({
      developerToken: 'dev-token',
      app: expect.objectContaining({ name: 'Playlister' }),
      suppressErrorDialog: true,
    }),
  );
});

it('does not load the script twice', async () => {
  finishLoading();
  await loadMusicKit('dev-token');
  expect(scripts).toHaveLength(0);
});

it('reports being offline, and can be tried again', async () => {
  const loading = loadMusicKit('dev-token');
  scripts[0]?.dispatchEvent(new Event('error'));
  await expect(loading).rejects.toMatchObject({ failure: { kind: 'offline' } });
  expect(scripts).toHaveLength(0);

  const retry = loadMusicKit('dev-token');
  expect(scripts).toHaveLength(1);
  finishLoading();
  await expect(retry).resolves.toBe(instance);
});

it('reports a failed configuration, keeping the cause', async () => {
  const cause = new Error('CONFIGURATION_ERROR');
  finishLoading(vi.fn().mockRejectedValue(cause));
  await expect(loadMusicKit('dev-token')).rejects.toMatchObject({
    failure: { kind: 'unknown' },
    cause,
  });
});
