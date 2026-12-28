import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicFailure } from '../music/errors.ts';
import {
  createFakeMusicService,
  type FakeMusicService,
  makeSong,
} from '../music/fake.ts';
import type { Song } from '../music/types.ts';
import { createStore, type Store } from '../store.ts';
import { createPlayerStore, type PlayerStore } from './playerStore.ts';

const song = (id: string) => makeSong({ id, title: `Song ${id}` });
const mixOf = (...ids: string[]) => {
  const songs = ids.map(song);
  return { mix: { songs, hers: songs, off: new Set<string>() } };
};
const unplayable: MusicFailure = { kind: 'unplayable' };

let service: FakeMusicService;
let mix: Store<{
  mix:
    | {
        songs: readonly Song[];
        hers: readonly Song[];
        off: ReadonlySet<string>;
      }
    | undefined;
}>;
let player: PlayerStore;
let announce: ReturnType<typeof vi.fn<(text: string) => void>>;
let isOnline: boolean;

const settle = () => vi.advanceTimersByTimeAsync(0);
const now = () => {
  const { current, status } = player.get();
  return current ? `${current.id} ${status}` : status;
};
const songAt = (index: number) => {
  const found = mix.get().mix?.songs[index];
  if (!found) throw new Error('No such song.');
  return found;
};
async function press(index: number) {
  player.press(songAt(index));
  await settle();
}

function setUp({ isAppleMobile = false } = {}) {
  service = createFakeMusicService();
  mix = createStore<ReturnType<typeof mix.get>>(mixOf('a', 'b', 'c', 'd'));
  announce = vi.fn();
  player = createPlayerStore(service, mix, {
    announce,
    isAppleMobile,
    isOnline: () => isOnline,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  isOnline = true;
  setUp();
});
afterEach(() => vi.useRealTimers());

describe('playing', () => {
  it('plays nothing until she asks', () => {
    expect(now()).toBe('stopped');
    expect(service.player.asked).toEqual([]);
  });

  it('plays the song she presses, then the ones after', async () => {
    player.press(songAt(1));
    expect(now()).toBe('b loading');
    await settle();
    expect(now()).toBe('b playing');
    expect(service.player.asked).toEqual([['b', 'c', 'd']]);
    service.player.finishSong();
    expect(now()).toBe('c playing');
  });

  it('plays from the start, pauses and carries on', async () => {
    player.toggle();
    await settle();
    expect(now()).toBe('a playing');
    player.toggle();
    expect(now()).toBe('a paused');
    expect(service.player.now?.isPaused).toBe(true);
    player.toggle();
    await settle();
    expect(now()).toBe('a playing');
    expect(service.player.asked).toHaveLength(1);
  });

  it('pauses and carries on when she presses the same song', async () => {
    await press(1);
    await press(1);
    expect(now()).toBe('b paused');
    await press(1);
    expect(now()).toBe('b playing');
    expect(service.player.asked).toHaveLength(1);
  });

  it('can be stopped from starting', async () => {
    service.player.hold = new Promise(() => {});
    await press(1);
    expect(now()).toBe('b loading');
    await press(1);
    expect(now()).toBe('b paused');
    expect(service.player.now).toBeUndefined();
    service.player.hold = undefined;
    await press(1);
    expect(now()).toBe('b playing');
  });

  it('follows only the last of several songs pressed quickly', async () => {
    player.press(songAt(1));
    player.press(songAt(3));
    await settle();
    expect(now()).toBe('d playing');
    expect(service.player.now?.songId).toBe('d');
  });

  it('follows a pause made elsewhere, such as from a keyboard', async () => {
    await press(1);
    service.player.emit({ state: 'paused', songId: 'b' });
    expect(now()).toBe('b paused');
  });

  it('goes back to the beginning after the last song', async () => {
    await press(3);
    service.player.finishSong();
    expect(now()).toBe('stopped');
    expect(player.get().current).toBeUndefined();
    expect(announce).toHaveBeenLastCalledWith('That’s the end of the mix.');
  });

  it('says nothing when songs start, change or pause', async () => {
    await press(0);
    service.player.finishSong();
    player.skip(1);
    await settle();
    player.toggle();
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('skipping', () => {
  it('goes forward and back', async () => {
    await press(1);
    player.skip(1);
    await settle();
    expect(now()).toBe('c playing');
    player.skip(-1);
    await settle();
    expect(now()).toBe('b playing');
  });

  it('stays paused', async () => {
    await press(1);
    player.toggle();
    player.skip(1);
    await settle();
    expect(now()).toBe('c paused');
    expect(service.player.now).toBeUndefined();
    player.toggle();
    await settle();
    expect(now()).toBe('c playing');
  });

  it('does nothing past either end', async () => {
    await press(0);
    expect(player.canSkip(-1)).toBe(false);
    player.skip(-1);
    expect(now()).toBe('a playing');
    await press(3);
    expect(player.canSkip(1)).toBe(false);
    player.skip(1);
    expect(now()).toBe('d playing');
  });
});

describe('songs that can’t be played', () => {
  const skippedTitles = () => {
    const { message } = player.get();
    return message?.kind === 'skipped' ? message.titles : undefined;
  };

  it('plays the next one, and says so', async () => {
    service.player.failures = { b: unplayable };
    await press(1);
    expect(now()).toBe('c playing');
    expect(skippedTitles()).toEqual(['Song b']);
    expect([...player.get().unplayable]).toEqual(['b']);
  });

  it('notices one passed over between songs', async () => {
    service.player.failures = { b: unplayable, d: unplayable };
    await press(0);
    service.player.finishSong();
    expect(now()).toBe('c playing');
    expect(skippedTitles()).toEqual(['Song b']);
    service.player.finishSong();
    expect(now()).toBe('stopped');
    expect(skippedTitles()).toEqual(['Song b', 'Song d']);
  });

  it('keeps saying so until dismissed', async () => {
    service.player.failures = { b: unplayable };
    await press(1);
    player.toggle();
    player.toggle();
    await settle();
    player.toggle();
    player.skip(1);
    await press(0);
    expect(skippedTitles()).toEqual(['Song b']);
  });

  it('counts afresh once dismissed', async () => {
    service.player.failures = { b: unplayable, d: unplayable };
    await press(1);
    player.dismiss();
    expect(player.get().message).toBeUndefined();
    expect(now()).toBe('c playing');
    service.player.finishSong();
    expect(skippedTitles()).toEqual(['Song d']);
  });

  it('passes over them backwards too', async () => {
    service.player.failures = { b: unplayable };
    await press(2);
    player.skip(-1);
    await settle();
    expect(now()).toBe('a playing');
    player.skip(1);
    await settle();
    expect(now()).toBe('c playing');
  });

  it('returns to her song if nothing before it can be played', async () => {
    service.player.failures = { a: unplayable, b: unplayable };
    await press(2);
    player.skip(-1);
    await settle();
    expect(now()).toBe('c playing');
    expect(player.canSkip(-1)).toBe(false);
  });

  it('does not play one when pressed again', async () => {
    service.player.failures = { b: unplayable };
    await press(1);
    await press(1);
    expect(now()).toBe('c playing');
    expect(service.player.asked).toHaveLength(2);
  });

  it('says if none of them can be played', async () => {
    for (const id of 'abcd') service.player.failures[id] = unplayable;
    await press(0);
    expect(player.get().message).toEqual({ kind: 'none-playable' });
    expect(player.get().status).toBe('stopped');
  });
});

describe('when nothing can play', () => {
  it('remembers the song, and does not run through the mix', async () => {
    service.player.failures = { b: { kind: 'offline' } };
    await press(1);
    expect(now()).toBe('b paused');
    expect(service.player.asked).toHaveLength(1);
    expect(player.get().message).toEqual({
      kind: 'failed',
      failure: { kind: 'offline' },
    });

    service.player.failures = {};
    player.retry();
    await settle();
    expect(now()).toBe('b playing');
    expect(player.get().message).toBeUndefined();
  });

  it('stops when a later song fails', async () => {
    service.player.failures = { b: { kind: 'rate-limited' } };
    await press(0);
    service.player.finishSong();
    expect(now()).toBe('b paused');
    player.dismiss();
    expect(now()).toBe('b paused');
    service.player.failures = {};
    player.toggle();
    await settle();
    expect(service.player.asked.at(-1)).toEqual(['b', 'c', 'd']);
  });

  it('asks for one more press if the browser blocks the sound', async () => {
    service.player.failures = { b: { kind: 'playback-blocked' } };
    await press(1);
    expect(now()).toBe('b paused');
    expect(player.get().message).toEqual({ kind: 'blocked' });
  });

  it('stops if she is signed out', async () => {
    await press(1);
    await service.signOut();
    expect(now()).toBe('b paused');
    expect(service.player.now).toBeUndefined();
    expect(player.get().message).toEqual({
      kind: 'failed',
      failure: { kind: 'signed-out' },
    });
  });
});

describe('carrying on when the service won’t', () => {
  it('starts the song again, which gives the reason', async () => {
    await press(1);
    player.toggle();
    service.player.resumeFailure = { kind: 'unknown' };
    service.player.failures = { b: { kind: 'other-device' } };
    player.toggle();
    await settle();
    expect(service.player.asked).toHaveLength(2);
    expect(now()).toBe('b paused');
    expect(player.get().message).toEqual({
      kind: 'failed',
      failure: { kind: 'other-device' },
    });
  });

  it('plays the song if that works', async () => {
    await press(1);
    player.toggle();
    service.player.resumeFailure = { kind: 'unknown' };
    player.toggle();
    await settle();
    expect(now()).toBe('b playing');
    expect(service.player.now).toEqual({ songId: 'b', isPaused: false });
  });

  it('does not start again if the reason is known', async () => {
    await press(1);
    player.toggle();
    service.player.resumeFailure = { kind: 'playback-blocked' };
    player.toggle();
    await settle();
    expect(service.player.asked).toHaveLength(1);
    expect(player.get().message).toEqual({ kind: 'blocked' });
  });
});

describe('signing out', () => {
  it('stops the music without asking her to sign in', async () => {
    await press(1);
    player.setSigningOut(true);
    expect(now()).toBe('b playing');
    await service.signOut();
    expect(service.player.now).toBeUndefined();
    expect(player.get().message).toBeUndefined();
  });

  it('leaves the music alone if it fails', async () => {
    await press(1);
    player.setSigningOut(true);
    player.setSigningOut(false);
    expect(now()).toBe('b playing');
    await service.signOut();
    expect(player.get().message).toMatchObject({
      failure: { kind: 'signed-out' },
    });
  });

  it('forgets which songs that account could not play', async () => {
    service.player.failures = { b: unplayable };
    await press(1);
    await service.signOut();
    expect(player.get().unplayable.size).toBe(0);
  });
});

describe('a song that is slow to load', () => {
  beforeEach(() => {
    service.player.hold = new Promise(() => {});
  });

  it('is mentioned once, if she asked for it', async () => {
    await press(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(announce.mock.calls).toEqual([['Loading Song b…']]);
  });

  it('is not mentioned if it followed another', async () => {
    service.player.hold = undefined;
    await press(0);
    service.player.emit({ state: 'loading', songId: 'b' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(announce).not.toHaveBeenCalled();
  });

  it('stops after 15 seconds with no connection', async () => {
    isOnline = false;
    await press(1);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(now()).toBe('b loading');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(now()).toBe('b paused');
    expect(player.get().message).toMatchObject({
      failure: { kind: 'offline' },
    });
  });

  it('stops after 30 seconds anyway', async () => {
    await press(1);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(now()).toBe('b loading');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(player.get().message).toMatchObject({
      failure: { kind: 'unknown' },
    });
    expect(service.player.now).toBeUndefined();
  });

  it('may have only paused to load more', async () => {
    service.player.hold = undefined;
    await press(1);
    service.player.emit({ state: 'loading', songId: 'b' });
    expect(now()).toBe('b loading');
    player.toggle();
    expect(service.player.now?.isPaused).toBe(true);
    player.toggle();
    await settle();
    // The same place in the song, not its beginning.
    expect(service.player.asked).toHaveLength(1);
  });
});

describe('a new order', () => {
  it('stops the music, and says so once', async () => {
    await press(1);
    mix.set(mixOf('d', 'b', 'a', 'c'));
    expect(now()).toBe('stopped');
    expect(service.player.now).toBeUndefined();
    expect(player.tellStopped('Shuffled again')).toBe(
      'Shuffled again. The music has stopped.',
    );
    expect(player.tellStopped('Shuffled again')).toBe('Shuffled again');
    player.toggle();
    await settle();
    expect(service.player.asked.at(-1)).toEqual(['d', 'b', 'a', 'c']);
  });

  it('is not mentioned once the music is playing again', async () => {
    await press(1);
    mix.set(mixOf('d', 'b', 'a', 'c'));
    await press(0);
    expect(player.tellStopped('Nothing changed.')).toBe('Nothing changed.');
  });

  it('says nothing of music that was not playing', async () => {
    await press(1);
    player.toggle();
    mix.set(mixOf('d', 'b', 'a', 'c'));
    expect(player.tellStopped('Shuffled again.')).toBe('Shuffled again.');
  });

  it('is not one if the songs are the same', async () => {
    await press(1);
    const { mix: before } = mix.get();
    if (!before) throw new Error('No mix.');
    mix.set({ mix: { ...before } });
    expect(now()).toBe('b playing');
  });

  it('forgets messages and songs that can’t be played', async () => {
    service.player.failures = { b: unplayable };
    await press(1);
    mix.set(mixOf('b', 'a'));
    expect(player.get().message).toBeUndefined();
    expect(player.get().unplayable.size).toBe(0);
  });

  it('is not started by a song that was still loading', async () => {
    let release = () => {};
    service.player.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await press(1);
    mix.set({ mix: undefined });
    release();
    await settle();
    expect(now()).toBe('stopped');
  });
});

describe('leaving', () => {
  it('pauses, and keeps the song', async () => {
    await press(1);
    player.pause();
    expect(now()).toBe('b paused');
    player.pause();
    expect(now()).toBe('b paused');
  });

  it('stops everything when closed', async () => {
    await press(1);
    player.close();
    expect(service.player.now).toBeUndefined();
    service.player.emit({ state: 'playing', songId: 'c' });
    mix.set(mixOf('x', 'y'));
    expect(now()).toBe('stopped');
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('on an iPhone', () => {
  beforeEach(() => setUp({ isAppleMobile: true }));

  it('says that the music stopped while she was away', async () => {
    await press(0);
    player.setVisible(false);
    service.player.emit({ state: 'loading', songId: 'b' });
    player.setVisible(true);
    expect(now()).toBe('b paused');
    expect(player.get().message).toEqual({ kind: 'away' });
  });

  it('says so if the next song was blocked', async () => {
    await press(0);
    player.setVisible(false);
    service.player.failures = { b: { kind: 'playback-blocked' } };
    service.player.finishSong();
    expect(player.get().message).toEqual({ kind: 'away' });
  });

  it('says nothing if the music carried on, or she paused it', async () => {
    await press(0);
    player.setVisible(false);
    service.player.finishSong();
    player.setVisible(true);
    expect(now()).toBe('b playing');
    player.setVisible(false);
    service.player.emit({ state: 'paused', songId: 'b' });
    player.setVisible(true);
    expect(player.get().message).toBeUndefined();
  });
});

describe('songs that are off', () => {
  function turnOff(...ids: string[]) {
    const { songs = [], hers = songs } = mix.get().mix ?? {};
    mix.set({ mix: { songs, hers, off: new Set(ids) } });
  }

  it('are passed over without a message, and the music carries on', async () => {
    await press(0);
    turnOff('b', 'c');
    expect(now()).toBe('a playing');
    expect(player.tellStopped('Fine.')).toBe('Fine.');
    service.player.finishSong();
    expect(now()).toBe('d playing');
    expect(player.get().message).toBeUndefined();
    expect(player.get().unplayable.size).toBe(0);
  });

  it('play when she presses them, then the next that is on', async () => {
    turnOff('b', 'c');
    await press(1);
    expect(now()).toBe('b playing');
    service.player.finishSong();
    expect(now()).toBe('d playing');
  });

  it('are passed over by Next and Previous', async () => {
    turnOff('b', 'c');
    await press(0);
    player.skip(1);
    await settle();
    expect(now()).toBe('d playing');
    player.skip(-1);
    await settle();
    expect(now()).toBe('a playing');
  });

  it('do not stop when turned off while playing', async () => {
    await press(1);
    turnOff('b');
    expect(now()).toBe('b playing');
    player.toggle();
    player.toggle();
    await settle();
    expect(now()).toBe('b playing');
    player.skip(1);
    await settle();
    expect(now()).toBe('c playing');
  });

  it('leave nothing to skip to, and the mix ends', async () => {
    await press(1);
    turnOff('a', 'c', 'd');
    expect(player.canSkip(1)).toBe(false);
    expect(player.canSkip(-1)).toBe(false);
    service.player.finishSong();
    expect(now()).toBe('stopped');
    expect(player.get().message).toBeUndefined();
    expect(announce).toHaveBeenLastCalledWith('That’s the end of the mix.');
  });

  it('are not where the mix starts', async () => {
    turnOff('a');
    player.toggle();
    await settle();
    expect(now()).toBe('b playing');
  });

  it('play nothing from the start if they are all off', async () => {
    turnOff('a', 'b', 'c', 'd');
    player.toggle();
    await settle();
    expect(now()).toBe('stopped');
    expect(service.player.asked).toEqual([]);
    await press(2);
    expect(now()).toBe('c playing');
  });

  it('are not tried in place of one that can’t be played', async () => {
    service.player.failures = { b: unplayable };
    turnOff('c');
    await press(1);
    expect(now()).toBe('d playing');
    expect(service.player.asked.map(([first]) => first)).toEqual(['b', 'd']);
  });

  it('are still off in a new order', async () => {
    const { mix: next } = mixOf('b', 'a', 'c');
    mix.set({ mix: { ...next, off: new Set(['c']) } });
    await press(1);
    service.player.finishSong();
    expect(now()).toBe('stopped');
  });

  it('are known from the beginning', async () => {
    turnOff('b');
    player = createPlayerStore(service, mix, {
      announce,
      isAppleMobile: false,
      isOnline: () => true,
    });
    await press(0);
    service.player.finishSong();
    expect(now()).toBe('c playing');
  });
});

describe('new songs coming and going among hers', () => {
  /** The same songs of hers, with others in between. */
  function mixIn(...ids: string[]) {
    const { mix: before } = mix.get();
    if (!before) throw new Error('No mix.');
    const songs = ids.map((id) => {
      const known = before.songs.find((one) => one.id === id);
      return known ?? before.hers.find((one) => one.id === id) ?? song(id);
    });
    mix.set({ mix: { ...before, songs } });
  }

  it('carries on, and then follows the new list', async () => {
    await press(1);
    mixIn('a', 'b', 'x', 'c', 'd');
    expect(now()).toBe('b playing');
    expect(player.tellStopped('Added.')).toBe('Added.');
    service.player.finishSong();
    expect(now()).toBe('x playing');
    mixIn('a', 'b', 'x', 'c', 'y', 'd');
    player.skip(1);
    await settle();
    expect(now()).toBe('c playing');
    service.player.finishSong();
    expect(now()).toBe('y playing');
  });

  it('goes past those taken out, without calling anything unplayable', async () => {
    mixIn('a', 'x', 'b', 'c', 'd');
    await press(0);
    mixIn('a', 'b', 'c', 'd');
    service.player.finishSong();
    expect(now()).toBe('b playing');
    expect(player.get().unplayable.size).toBe(0);
    expect(player.get().message).toBeUndefined();
  });

  it('stops only if the song she is on is taken out', async () => {
    mixIn('a', 'x', 'b', 'c', 'd');
    await press(1);
    expect(now()).toBe('x playing');
    mixIn('a', 'b', 'c', 'd');
    expect(now()).toBe('stopped');
    expect(service.player.now).toBeUndefined();
    expect(player.tellStopped('Taken out.')).toBe(
      'Taken out. The music has stopped.',
    );
  });

  it('keeps a paused song paused', async () => {
    await press(1);
    player.pause();
    mixIn('a', 'b', 'x', 'c', 'd');
    expect(now()).toBe('b paused');
    player.toggle();
    await settle();
    service.player.finishSong();
    expect(now()).toBe('x playing');
  });

  it('follows the new list when the song she asked for is still loading', async () => {
    let release = () => {};
    service.player.hold = new Promise((resolve) => {
      release = resolve;
    });
    await press(1);
    mixIn('a', 'b', 'x', 'c', 'd');
    release();
    await settle();
    expect(now()).toBe('b playing');
    service.player.finishSong();
    expect(now()).toBe('x playing');
  });

  it('goes to the new list’s next song if that one can’t be played', async () => {
    let release = () => {};
    service.player.failures.b = unplayable;
    service.player.hold = new Promise((resolve) => {
      release = resolve;
    });
    await press(1);
    mixIn('a', 'b', 'x', 'c', 'd');
    release();
    await settle();
    expect(now()).toBe('x playing');
    service.player.finishSong();
    expect(now()).toBe('c playing');
  });

  it('remembers which songs can’t be played', async () => {
    service.player.failures.b = unplayable;
    await press(1);
    expect(player.get().unplayable).toEqual(new Set(['b']));
    mixIn('a', 'b', 'x', 'c', 'd');
    expect(player.get().unplayable).toEqual(new Set(['b']));
  });

  it('offers to play again once there is something new to try', async () => {
    for (const id of ['a', 'b', 'c', 'd']) {
      service.player.failures[id] = unplayable;
    }
    await press(0);
    expect(player.get().message?.kind).toBe('none-playable');
    mixIn('a', 'b', 'x', 'c', 'd');
    expect(player.get().message).toBeUndefined();
  });
});
