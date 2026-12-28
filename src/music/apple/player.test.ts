import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicFailure } from '../errors.ts';
import { makeSong } from '../fake.ts';
import type { MusicService, PlayerEvent } from '../service.ts';
import {
  connectionLost,
  createFakeMusicKit,
  type FakeMusicKit,
  makeToken,
} from './fakeMusicKit.ts';
import {
  type FakePlayback,
  musicKitError,
  playback as states,
} from './fakePlayback.ts';
import { createAppleMusicService } from './index.ts';
import { loadMusicKit } from './musicKit.ts';

vi.mock('./musicKit.ts');

let kit: FakeMusicKit;
let apple: FakePlayback;
let service: MusicService;
let events: PlayerEvent[];

const songs = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    makeSong({ id: `${from + index}` }),
  );
const ids = (from: number, to: number) => songs(from, to).map(({ id }) => id);
const failure = (kind: MusicFailure['kind']) => ({ failure: { kind } });
/** Long enough for the player to be sure of what MusicKit is doing. */
const settle = () => vi.advanceTimersByTimeAsync(200);

async function setUp(options?: { signedIn: boolean }) {
  kit = createFakeMusicKit(options);
  apple = kit.playback;
  vi.mocked(loadMusicKit).mockImplementation(async () => kit.instance);
  service = createAppleMusicService(
    makeToken({ exp: Date.now() / 1000 + 86_400 }),
  );
  await vi.waitFor(() => expect(service.getSignInState()).not.toBe('checking'));
  events = [];
  service.player.onChange((event) => events.push(event));
}

beforeEach(async () => {
  vi.useFakeTimers();
  await setUp();
});
afterEach(() => vi.useRealTimers());

it('plays the first song, then the others in the order given', async () => {
  const mix = [makeSong({ id: 'c' }), makeSong({ id: 'a' })];
  await service.player.play([...mix, makeSong({ id: 'b' })]);
  await apple.finishSong();
  await apple.finishSong();
  await settle();
  expect(apple.heard).toEqual(['c', 'a', 'b']);
  expect(events.at(-1)).toEqual({ state: 'playing', songId: 'b' });
});

it("turns off MusicKit's own shuffling, repeating and suggestions", async () => {
  await service.player.play(songs(1, 3));
  expect(kit.instance).toMatchObject({
    shuffleMode: 0,
    repeatMode: 0,
    autoplayEnabled: false,
  });
});

it('looks up a long mix one request at a time, because Apple refuses many at once', async () => {
  await service.player.play(songs(1, 209));
  expect(apple.lookups).toEqual([ids(1, 16)]);
  for (let song = 1; song < 209; song++) {
    await apple.finishSong();
    await settle();
  }
  expect(apple.heard).toEqual(ids(1, 209));
  expect(apple.lookups.every(({ length }) => length <= 16)).toBe(true);
  expect(apple.lookups.flat()).toEqual(ids(1, 209));

  await apple.finishSong();
  await settle();
  expect(events.at(-1)).toEqual({ state: 'ended' });
});

it('uses the songs it has looked up already', async () => {
  await service.player.play(songs(1, 40));
  await service.player.play(songs(5, 40));
  expect(apple.heard).toEqual(['1', '5']);
  expect(apple.lookups).toHaveLength(1);
});

it('looks songs up again if they are now in another order', async () => {
  await service.player.play(songs(1, 5));
  const [, two, three, ...rest] = songs(1, 5);
  if (!two || !three) throw new Error('Too few songs.');
  await service.player.play([three, two, ...rest]);
  await apple.finishSong();
  expect(apple.heard).toEqual(['1', '3', '2']);
});

it('carries on if it could not look up more songs in time', async () => {
  await service.player.play(songs(1, 20));
  for (let song = 1; song < 16; song++) {
    apple.lookupError = musicKitError('REQUEST_ERROR');
    await apple.finishSong();
    await settle();
  }
  apple.lookupError = undefined;
  await apple.finishSong();
  await settle();
  expect(apple.heard).toEqual(ids(1, 17));
});

it('says that a song it was asked for cannot be played', async () => {
  apple.notFound = ['1'];
  apple.leftOut = ['3'];
  apple.failures = {
    5: musicKitError('CONTENT_UNAVAILABLE'),
    7: musicKitError('CONTENT_RESTRICTED'),
  };
  for (const song of [1, 3, 5, 7]) {
    await expect(service.player.play(songs(song, 9))).rejects.toMatchObject(
      failure('unplayable'),
    );
  }
  await expect(service.player.play(songs(3, 3))).rejects.toMatchObject(
    failure('unplayable'),
  );
  expect(apple.heard).toEqual([]);
});

it('passes over later songs that cannot be played', async () => {
  apple.notFound = ['2', '21'];
  apple.leftOut = ['4', '20'];
  apple.failures = {
    6: musicKitError('CONTENT_UNAVAILABLE'),
    7: musicKitError('CONTENT_RESTRICTED'),
  };
  await service.player.play(songs(1, 24));
  for (let song = 0; song < 17; song++) {
    await apple.finishSong();
    await settle();
  }
  const refused = ['2', '4', '6', '7', '20', '21'];
  expect(apple.heard).toEqual(ids(1, 24).filter((id) => !refused.includes(id)));
  expect(events.some(({ state }) => state === 'failed')).toBe(false);
  await apple.finishSong();
  await settle();
  expect(events.at(-1)).toEqual({ state: 'ended' });
});

it.each<[string, Error, MusicFailure['kind']]>([
  ['no connection', connectionLost(), 'offline'],
  ['no reply to a lookup', musicKitError('NETWORK_ERROR'), 'offline'],
  ['another device', musicKitError('DEVICE_LIMIT'), 'other-device'],
  ['an expired sign-in', musicKitError('TOKEN_EXPIRED'), 'signed-out'],
  ['a refused sign-in', musicKitError('AUTHORIZATION_ERROR'), 'signed-out'],
  ['no subscription', musicKitError('SUBSCRIPTION_ERROR'), 'no-subscription'],
  [
    'no protection',
    musicKitError('CONTENT_UNSUPPORTED'),
    'unsupported-browser',
  ],
  [
    'sound that is blocked',
    musicKitError('USER_INTERACTION_REQUIRED'),
    'playback-blocked',
  ],
  [
    'sound that the browser itself blocks',
    new DOMException('no', 'NotAllowedError'),
    'playback-blocked',
  ],
  ['anything else', musicKitError('MEDIA_PLAYBACK'), 'unknown'],
])('explains %s, when starting and between songs', async (_, error, kind) => {
  apple.failures = { 1: error, 3: error };
  await expect(service.player.play(songs(1, 4))).rejects.toMatchObject(
    failure(kind),
  );
  await setUp();
  apple.failures = { 3: error };
  await service.player.play(songs(2, 4));
  await apple.finishSong();
  await settle();
  expect(events.at(-1)).toEqual({
    state: 'failed',
    songId: '3',
    failure: { kind },
  });
  expect(apple.heard).toEqual(['2']);
});

it('says that Apple asks for a pause when a lookup has no readable reply', async () => {
  // What a 429 looked like with a real account.
  apple.lookupError = musicKitError('REQUEST_ERROR');
  await expect(service.player.play(songs(1, 4))).rejects.toMatchObject(
    failure('rate-limited'),
  );
  await service.player.play(songs(1, 4));
  expect(apple.heard).toEqual(['1']);
});

it('lets her sign in again after Apple turns down her sign-in', async () => {
  apple.failures = { 1: musicKitError('TOKEN_EXPIRED') };
  await service.player.play(songs(1, 4)).catch(() => {});
  // MusicKit's authorize() does nothing while it keeps the old one.
  expect(service.getSignInState()).toBe('signed-out');
});

it('needs her to be signed in', async () => {
  await setUp({ signedIn: false });
  await expect(service.player.play(songs(1, 4))).rejects.toMatchObject(
    failure('signed-out'),
  );
  expect(apple.lookups).toEqual([]);
});

it('never plays previews to someone with no subscription', async () => {
  apple.isSubscribed = false;
  await expect(service.player.play(songs(1, 4))).rejects.toMatchObject(
    failure('no-subscription'),
  );
  expect(apple.heard).toEqual([]);
});

it('never lets a preview be heard in a browser that can only play those', async () => {
  apple.canPlayFull = false;
  await expect(service.player.play(songs(1, 4))).rejects.toMatchObject(
    failure('unsupported-browser'),
  );
  expect(apple.heard).toEqual(['1 (silent)']);
  await settle();
  expect(kit.instance.nowPlayingItem).toBeUndefined();
});

it('stops rather than following a song with a preview', async () => {
  await service.player.play(songs(1, 4));
  apple.isSubscribed = false;
  await apple.finishSong();
  await settle();
  expect(apple.heard).toEqual(['1', '2 (silent)']);
  expect(events.at(-1)).toEqual({
    state: 'failed',
    songId: '2',
    failure: { kind: 'no-subscription' },
  });
  expect(kit.instance.nowPlayingItem).toBeUndefined();
  apple.isSubscribed = true;
  await service.player.play(songs(2, 4));
  expect(apple.heard.at(-1)).toBe('2');
});

it('pauses, and carries on', async () => {
  await service.player.play(songs(1, 4));
  service.player.pause();
  await settle();
  expect(events.at(-1)).toEqual({ state: 'paused', songId: '1' });
  await service.player.resume();
  await settle();
  expect(events.at(-1)).toEqual({ state: 'playing', songId: '1' });
  expect(apple.heard).toEqual(['1']);
});

it('tells of every song, however quickly they change', async () => {
  // Otherwise one it missed would seem to have been passed over.
  await service.player.play(songs(1, 4));
  await apple.finishSong();
  await apple.finishSong();
  await settle();
  const told = events.map(({ state, ...rest }) => [
    state,
    ...Object.values(rest),
  ]);
  expect(told).toEqual([
    ['playing', '1'],
    ['loading', '2'],
    ['loading', '3'],
    ['playing', '3'],
  ]);
});

it('says when a song has to wait', async () => {
  await service.player.play(songs(1, 4));
  await settle();
  apple.become(states.waiting);
  await settle();
  expect(events.at(-1)).toEqual({ state: 'loading', songId: '1' });
});

it('plays only the latest of several songs pressed quickly', async () => {
  let release = () => {};
  apple.hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = service.player.play(songs(1, 4));
  await settle();
  const second = service.player.play(songs(30, 34));
  await settle();
  release();
  await Promise.all([first, second]);
  await settle();
  expect(kit.instance.nowPlayingItem?.id).toBe('30');
  expect(events.at(-1)).toEqual({ state: 'playing', songId: '30' });
});

it('stays silent if stopped while a song loads', async () => {
  let release = () => {};
  apple.hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const starting = service.player.play(songs(1, 4));
  await settle();
  service.player.stop();
  release();
  await starting;
  await settle();
  expect(kit.instance.nowPlayingItem).toBeUndefined();
  expect(events).toEqual([]);
});

it('stops, and says no more', async () => {
  await service.player.play(songs(1, 4));
  await settle();
  events = [];
  service.player.stop();
  await settle();
  expect(kit.instance.nowPlayingItem).toBeUndefined();
  expect(events).toEqual([]);
});

it('says why a song broke off', async () => {
  await service.player.play(songs(1, 4));
  await settle();
  apple.breakOff(connectionLost());
  await settle();
  expect(events.at(-1)).toEqual({
    state: 'failed',
    songId: '1',
    failure: { kind: 'offline' },
  });
});

it('does not mind the next song failing to load early', async () => {
  await service.player.play(songs(1, 4));
  await settle();
  events = [];
  apple.failToPreload('2');
  await settle();
  expect(events).toEqual([]);
  expect(kit.instance.nowPlayingItem?.id).toBe('1');
});

/** Holds back lookups until the function it returns is called. */
function holdLookups() {
  let release = () => {};
  apple.holdLookups = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    apple.holdLookups = undefined;
    release();
    return settle();
  };
}
const pick = (...wanted: number[]) =>
  wanted.map((id) => makeSong({ id: `${id}` }));

it('is not held up for ever by a lookup that never answers', async () => {
  holdLookups();
  const stalled = service.player.play(songs(1, 40));
  await vi.advanceTimersByTimeAsync(30_000);
  service.player.stop();
  apple.holdLookups = undefined;
  await service.player.play(songs(1, 40));
  expect(apple.heard).toEqual(['1']);
  await expect(Promise.race([stalled, 'waiting'])).resolves.toBe('waiting');
});

it('looks up more songs even if an earlier lookup for more never answers', async () => {
  await service.player.play(songs(1, 40));
  holdLookups();
  await service.player.play(songs(13, 40));
  await vi.advanceTimersByTimeAsync(10_000);
  apple.holdLookups = undefined;
  await service.player.play(songs(14, 40));
  for (let song = 14; song < 40; song++) {
    await apple.finishSong();
    await settle();
  }
  expect(apple.heard).toEqual(['1', '13', ...ids(14, 40)]);
});

it('recovers if an abandoned lookup replaces the queue later', async () => {
  const release = holdLookups();
  void service.player.play(songs(1, 5));
  await vi.advanceTimersByTimeAsync(10_000);
  apple.holdLookups = undefined;
  await service.player.play(songs(30, 34));
  expect(apple.heard).toEqual(['30']);
  await release();
  expect(kit.instance.nowPlayingItem?.id).toBe('30');
  await apple.finishSong();
  await settle();
  expect(apple.heard).toEqual(['30', '30', '31']);
  expect(events.at(-1)).toEqual({ state: 'playing', songId: '31' });
});

it('does not start by itself if that happens while she has paused', async () => {
  const release = holdLookups();
  void service.player.play(songs(1, 5));
  await vi.advanceTimersByTimeAsync(10_000);
  apple.holdLookups = undefined;
  await service.player.play(songs(30, 34));
  service.player.pause();
  await release();
  expect(kit.instance.nowPlayingItem).toBeUndefined();
  // The songs in the queue are no longer hers.
  await expect(service.player.resume()).rejects.toMatchObject(
    failure('unknown'),
  );
  expect(apple.heard).toEqual(['30']);
});

it('recovers if that happens while another song loads', async () => {
  const release = holdLookups();
  void service.player.play(songs(1, 5));
  await vi.advanceTimersByTimeAsync(10_000);
  apple.holdLookups = undefined;
  let load = () => {};
  apple.hold = new Promise<void>((resolve) => {
    load = resolve;
  });
  const second = service.player.play(songs(30, 34));
  await settle();
  await release();
  load();
  await second;
  await apple.finishSong();
  await settle();
  expect(kit.instance.nowPlayingItem?.id).toBe('31');
  expect(apple.heard).not.toContain('2');
});

it('never follows a new order with songs from the old one', async () => {
  await service.player.play(songs(1, 40));
  const release = holdLookups();
  // Near enough to the end of the queue to look up 17 onwards.
  await service.player.play(songs(13, 40));
  const starting = service.player.play(pick(16, 1, 2, 3));
  await settle();
  await release();
  await starting;
  await apple.finishSong();
  await settle();
  await apple.finishSong();
  await settle();
  expect(apple.heard).toEqual(['1', '13', '16', '1', '2']);
});

it('never does so even if the old songs arrive very late', async () => {
  await service.player.play(songs(1, 40));
  const release = holdLookups();
  await service.player.play(songs(13, 40));
  const starting = service.player.play(pick(16, 1, 2, 3));
  await vi.advanceTimersByTimeAsync(10_000);
  apple.holdLookups = undefined;
  await starting;
  await release();
  await apple.finishSong();
  await settle();
  const heard = apple.heard.filter((id) => !id.endsWith('(silent)'));
  expect(heard).toEqual(['1', '13', '16', '1']);
  expect(events.at(-1)).toEqual({ state: 'playing', songId: '1' });
});

it('says so if MusicKit does not carry on after a pause', async () => {
  await service.player.play(songs(1, 4));
  service.player.pause();
  await settle();
  apple.ignoresPlay = true;
  const resuming = service.player.resume();
  resuming.catch(() => {});
  await settle();
  await expect(resuming).rejects.toMatchObject(failure('unknown'));
});

it('can be paused while it looks up the next song by itself', async () => {
  await service.player.play(songs(1, 16));
  await service.player.play(songs(1, 17));
  apple.lookupError = musicKitError('REQUEST_ERROR');
  await service.player.play(songs(16, 17));
  await settle();
  const release = holdLookups();
  await apple.finishSong();
  await settle();
  expect(events.at(-1)).toEqual({ state: 'loading', songId: '16' });
  service.player.pause();
  await release();
  expect(apple.heard.at(-1)).toBe('16');
  expect(kit.instance.nowPlayingItem).toBeUndefined();
});

it('tries refused songs again for another account', async () => {
  apple.notFound = ['2'];
  await service.player.play(songs(1, 3));
  await service.signOut();
  await service.signIn().catch(() => {});
  apple.notFound = [];
  await service.player.play(songs(2, 3));
  expect(apple.heard).toEqual(['1', '2']);
});

describe('songs to pass over', () => {
  const passOver = (...songIds: string[]) =>
    service.player.passOver(new Set(songIds));

  it('leaves them out, without a gap if it knows in time', async () => {
    passOver('2', '3');
    await service.player.play(songs(1, 5));
    expect(apple.lookups).toEqual([['1', '4', '5']]);
    await apple.finishSong();
    await settle();
    expect(apple.heard).toEqual(['1', '4']);
  });

  it('still plays one she asks for', async () => {
    passOver('2', '3');
    await service.player.play(songs(2, 4));
    await apple.finishSong();
    await settle();
    expect(apple.heard).toEqual(['2', '4']);
  });

  it('never lets one be heard that it had lined up already', async () => {
    await service.player.play(songs(1, 5));
    passOver('2', '3');
    await apple.finishSong();
    await settle();
    expect(apple.heard).toEqual(['1', '2 (silent)', '4']);
    expect(kit.instance.volume).toBe(1);
    expect(apple.lookups).toHaveLength(1);
    expect(events).not.toContainEqual({ state: 'playing', songId: '2' });
    expect(events.at(-1)).toEqual({ state: 'playing', songId: '4' });
  });

  it('plays one again once it is wanted, even just before its turn', async () => {
    passOver('2');
    await service.player.play(songs(1, 4));
    passOver();
    for (let song = 1; song < 4; song++) {
      await apple.finishSong();
      await settle();
    }
    expect(apple.heard).toEqual(['1', '3 (silent)', '2', '3', '4']);
  });

  it('carries on with the song that is playing', async () => {
    await service.player.play(songs(1, 3));
    passOver('1', '2');
    await settle();
    expect(apple.heard).toEqual(['1']);
    service.player.pause();
    await service.player.resume();
    await apple.finishSong();
    await settle();
    expect(apple.heard.at(-1)).toBe('3');
  });

  it.each([
    ['lined up', () => {}],
    ['not looked up', () => passOver('2', '3')],
  ])('ends when only those are left, %s', async (_, before) => {
    before();
    await service.player.play(songs(1, 3));
    passOver('2', '3');
    await apple.finishSong();
    await settle();
    expect(events.at(-1)).toEqual({ state: 'ended' });
    expect(kit.instance.nowPlayingItem).toBeUndefined();
  });

  it('adds one that is wanted after all to the end of the queue', async () => {
    passOver('2', '3');
    await service.player.play(songs(1, 3));
    passOver('3');
    await settle();
    expect(apple.lookups).toEqual([['1'], ['2']]);
  });

  it('passes over one turned off while it is being looked up', async () => {
    await service.player.play(songs(1, 17));
    apple.leftOut = [];
    passOver(...ids(2, 16));
    let answer = () => {};
    apple.holdLookups = new Promise((resolve) => {
      answer = resolve;
    });
    await apple.finishSong();
    await settle();
    passOver(...ids(2, 17));
    answer();
    await settle();
    expect(apple.heard.at(-1)).toBe('2 (silent)');
    expect(events.at(-1)).toEqual({ state: 'ended' });
  });

  it('keeps to them through a long mix', async () => {
    const isEven = (id: string) => Number(id) % 2 === 0;
    await service.player.play(songs(1, 60));
    passOver(...ids(1, 60).filter(isEven));
    for (let song = 1; song < 30; song++) {
      await apple.finishSong();
      await settle();
    }
    const audible = apple.heard.filter((id) => !id.includes('silent'));
    expect(audible).toEqual(ids(1, 60).filter((id) => !isEven(id)));
    expect(apple.lookups.every(({ length }) => length <= 16)).toBe(true);
  });
});

describe('a list that changes while it plays', () => {
  const pickIds = (...wanted: (number | string)[]) =>
    wanted.map((id) => makeSong({ id: `${id}` }));

  it('plays a song put in after the queue was made', async () => {
    await service.player.play(songs(1, 4));
    service.player.reorder(pickIds(1, 'new', 2, 3, 4));
    await settle();
    expect(apple.heard).toEqual(['1']);
    for (let times = 0; times < 4; times++) {
      await apple.finishSong();
      await settle();
    }
    expect(apple.heard).toEqual(['1', '2 (silent)', 'new', '2', '3', '4']);
    expect(events).not.toContainEqual({
      state: 'playing',
      songId: '2 (silent)',
    });
    expect(events.at(-1)).toEqual({ state: 'playing', songId: '4' });
  });

  it('never plays a song that was taken out', async () => {
    await service.player.play(pickIds(1, 'new', 2, 3));
    service.player.reorder(pickIds(1, 2, 3));
    await apple.finishSong();
    await settle();
    expect(apple.heard).toEqual(['1', 'new (silent)', '2']);
    expect(events.at(-1)).toEqual({ state: 'playing', songId: '2' });
  });

  it('goes on if a song taken out was next, and can’t load', async () => {
    await service.player.play(pickIds(1, 'new', 2, 3));
    apple.failures.new = musicKitError('CONTENT_UNAVAILABLE');
    service.player.reorder(pickIds(1, 2, 3));
    await apple.finishSong();
    await settle();
    expect(apple.heard).toEqual(['1', '2']);
  });

  it('adds songs to the end of a queue that is still right', async () => {
    await service.player.play(songs(1, 3));
    service.player.reorder([...songs(1, 3), makeSong({ id: 'new' })]);
    await settle();
    for (let times = 0; times < 3; times++) {
      await apple.finishSong();
      await settle();
    }
    expect(apple.heard).toEqual(['1', '2', '3', 'new']);
  });

  it('starts the right song if it changes between two', async () => {
    await service.player.play(songs(1, 17));
    await settle();
    // Leaves only one that it has yet to look up.
    service.player.passOver(new Set(ids(2, 16)));
    let release = () => {};
    apple.holdLookups = new Promise((resolve) => {
      release = resolve;
    });
    await apple.finishSong();
    await settle();
    service.player.reorder(pickIds(1, 'new', ...ids(2, 17)));
    release();
    apple.holdLookups = undefined;
    await settle();
    expect(apple.heard.at(-1)).toBe('new');
    await apple.finishSong();
    await settle();
    expect(apple.heard.at(-1)).toBe('17');
  });

  it('plays nothing when nothing was playing', async () => {
    service.player.reorder(songs(1, 3));
    await settle();
    expect(apple.heard).toEqual([]);
    expect(apple.lookups).toEqual([]);
  });
});
