import { expect, test, vi } from 'vitest';
import {
  createFakeMusicKit,
  httpError,
  makeToken,
} from '../music/apple/fakeMusicKit.ts';
import { libraryTrack } from '../music/apple/fixtures.ts';
import { createAppleMusicService } from '../music/apple/index.ts';
import { loadMusicKit } from '../music/apple/musicKit.ts';
import { createPicksStore, type PlaylistAdd } from './picksStore.ts';

vi.mock('../music/apple/musicKit.ts');

const PLAYLIST = '/v1/me/library/playlists/p.1/tracks';
const TOTAL = 450;

/** Her library, with one playlist of 450 songs. Every hundredth has gone. */
async function setUp() {
  const kit = createFakeMusicKit();
  vi.mocked(loadMusicKit).mockResolvedValue(kit.instance);
  const tracks = Array.from({ length: TOTAL }, (_, index) => ({
    ...libraryTrack,
    id: `i.${index}`,
    attributes: {
      name: `Song ${index}`,
      artistName: 'Someone',
      ...(index % 100 !== 99 && { playParams: { id: `i.${index}` } }),
    },
  }));
  kit.respond = ({ path }) => {
    if (!path.startsWith(PLAYLIST)) {
      return { data: [{ id: 'p.1', attributes: { name: 'Road trip' } }] };
    }
    const offset = Number(/offset=(\d+)/.exec(path)?.[1] ?? 0);
    const end = offset + 100;
    return {
      data: tracks.slice(offset, end),
      meta: { total: TOTAL },
      ...(end < TOTAL && { next: `${PLAYLIST}?offset=${end}` }),
    };
  };
  const token = makeToken({ exp: Date.now() / 1000 + 3600 });
  const service = createAppleMusicService(token);
  await vi.waitFor(() => expect(service.getSignInState()).toBe('signed-in'));
  const store = createPicksStore(service, undefined, () => {});
  const seen: PlaylistAdd[] = [];
  store.subscribe(() => {
    const { playlistAdd } = store.get();
    if (playlistAdd) seen.push(playlistAdd);
  });
  const [playlist] = await service.getLibraryPlaylists();
  if (!playlist) throw new Error('No playlist.');
  return { kit, store, seen, playlist };
}

test('a long playlist on Apple Music loads in full, showing progress', async () => {
  const { store, seen, playlist } = await setUp();
  expect(playlist.name).toBe('Road trip');
  store.addPlaylist(playlist);
  await vi.waitFor(() => expect(seen.at(-1)?.state).toBe('added'));

  const progress = seen.flatMap((add) =>
    add.state === 'adding' && add.loaded ? [[add.loaded, add.total]] : [],
  );
  expect(progress).toEqual(
    [100, 200, 300, 400, 450].map((loaded) => [loaded, TOTAL]),
  );
  expect(store.get().picks.items).toHaveLength(446);
  expect(seen.at(-1)).toMatchObject({
    added: 446,
    unavailable: [99, 199, 299, 399].map((index) => ({
      title: `Song ${index}`,
      artist: 'Someone',
    })),
  });
});

test('part of a long playlist is never added', async () => {
  const { kit, store, seen, playlist } = await setUp();
  const { respond } = kit;
  kit.respond = (request) => {
    if (request.path.includes('offset=300')) throw httpError(429);
    return respond(request);
  };
  store.addPlaylist(playlist);
  await vi.waitFor(() => expect(seen.at(-1)?.state).toBe('failed'));
  expect(seen.at(-1)).toMatchObject({ failure: { kind: 'rate-limited' } });
  expect(store.get().picks.items).toEqual([]);
});
