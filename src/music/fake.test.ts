import { describe, expect, it, vi } from 'vitest';
import { createRandom } from '../shuffle/random.ts';
import { MusicServiceError } from './errors.ts';
import { createFakeMusicService, makeSong } from './fake.ts';

const artist = { id: 'ar1', name: 'The Examples' };
const album = { id: 'al1', title: 'First', artist: 'The Examples' };
const one = makeSong({ id: 's1', title: 'One', albumId: 'al1' });
const two = makeSong({ id: 's2', title: 'Two', albumId: 'al1' });
const other = makeSong({ id: 's3', title: 'Other', albumId: 'al2' });
const playlist = { id: 'p1', name: 'Driving' };

function setUp() {
  return createFakeMusicService({
    artists: [artist],
    albums: [album, { id: 'al2', title: 'Second', artist: 'Someone Else' }],
    songs: [one, two, other],
    playlists: [
      { playlist, songs: [two, one], unavailable: [{ title: 'Gone' }] },
    ],
  });
}

describe('fake music service', () => {
  it('searches names and titles, ignoring case', async () => {
    const service = setUp();
    expect(await service.search('first')).toEqual({
      artists: [],
      albums: [album],
      songs: [],
    });
    expect((await service.search('EXAMPLES')).artists).toEqual([artist]);
    expect((await service.search('two')).songs).toEqual([two]);
  });

  it('resolves with empty lists when nothing matches', async () => {
    expect(await setUp().search('zzz')).toEqual({
      artists: [],
      albums: [],
      songs: [],
    });
  });

  it("lists an artist's albums and an album's songs", async () => {
    const service = setUp();
    expect(await service.getArtistAlbums('ar1')).toEqual([album]);
    expect(await service.getAlbumSongs('al1')).toEqual([one, two]);
  });

  it("passes on that a song can't be played", async () => {
    const gone = makeSong({ id: 's4', albumId: 'al1', unavailable: true });
    const service = createFakeMusicService({ albums: [album], songs: [gone] });
    expect(await service.getAlbumSongs('al1')).toEqual([gone]);
    expect((await service.search('song')).songs).toEqual([gone]);
  });

  it('lists playlists and their songs, reporting progress', async () => {
    const service = setUp();
    const onProgress = vi.fn();
    expect(await service.getLibraryPlaylists()).toEqual([playlist]);
    expect(await service.getPlaylistSongs('p1', { onProgress })).toEqual({
      songs: [two, one],
      unavailable: [{ title: 'Gone' }],
    });
    expect(onProgress).toHaveBeenCalledWith(2, 2);
  });

  it('rejects for an unknown ID', async () => {
    await expect(setUp().getAlbumSongs('nope')).rejects.toMatchObject({
      failure: { kind: 'unknown' },
    });
  });

  it('records what was saved, in order, as a new playlist each time', async () => {
    const service = setUp();
    const first = await service.createPlaylist({
      name: 'Mix',
      songs: [other, one],
    });
    const second = await service.createPlaylist({ name: 'Mix', songs: [one] });

    expect(first).toMatchObject({ name: 'Mix' });
    expect(second.id).not.toBe(first.id);
    expect(service.created.map(({ songs }) => songs)).toEqual([
      [other, one],
      [one],
    ]);
    expect((await service.getPlaylistSongs(first.id)).songs).toEqual([
      other,
      one,
    ]);
  });

  it('fails the next call with a chosen failure, once', async () => {
    const service = setUp();
    service.failNext({ kind: 'rate-limited', retryAfterSeconds: 5 });

    const error = await service.search('one').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MusicServiceError);
    expect(error).toMatchObject({
      failure: { kind: 'rate-limited', retryAfterSeconds: 5 },
    });
    await expect(service.search('one')).resolves.toBeDefined();
  });

  it('rejects with the reason when aborted', async () => {
    const reason = new Error('newer search');
    await expect(
      setUp().search('one', { signal: AbortSignal.abort(reason) }),
    ).rejects.toBe(reason);
  });

  it('signs in and out, telling listeners until they stop', async () => {
    const service = createFakeMusicService({
      signInState: 'signed-out',
    });
    const listener = vi.fn();
    const stop = service.onSignInStateChange(listener);

    await expect(service.getLibraryPlaylists()).rejects.toMatchObject({
      failure: { kind: 'signed-out' },
    });
    await service.signIn();
    expect(service.getSignInState()).toBe('signed-in');
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    await service.signOut();
    expect(service.getSignInState()).toBe('signed-out');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('related songs in the fake', () => {
  const related = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) =>
    makeSong({ id: name, artist: name }),
  );
  const mine = [makeSong({ id: 'mine', artist: 'B' })];
  const find = (max: number, seed = 1) =>
    createFakeMusicService({
      related: [...related, makeSong({ id: 'gone', unavailable: true })],
    }).getRelatedSongs(mine, max, createRandom(seed));
  const idsOf = (songs: { id: string }[]) => songs.map(({ id }) => id).join('');

  it('leaves out her artists and songs that are unavailable', async () => {
    expect(idsOf(await find(50))).toBe('ACDEF');
  });

  it('chooses by seed, and keeps the best first', async () => {
    const choices = [];
    for (const seed of [1, 2, 3, 4]) {
      const chosen = idsOf(await find(3, seed));
      expect(chosen).toHaveLength(3);
      expect([...chosen].sort().join('')).toBe(chosen);
      expect(idsOf(await find(3, seed))).toBe(chosen);
      choices.push(chosen);
    }
    expect(new Set(choices).size).toBeGreaterThan(1);
  });
});
