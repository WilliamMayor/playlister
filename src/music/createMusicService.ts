import { createAppleMusicService } from './apple/index.ts';
import { MusicServiceError } from './errors.ts';
import type { MusicService } from './service.ts';

/** The only place that knows which services exist. */
export function createMusicService(
  developerToken: string | undefined,
): MusicService {
  return developerToken
    ? createAppleMusicService(developerToken)
    : createMissingMusicService();
}

/** For a build with no Apple token. Nobody can sign in, so nothing works. */
function createMissingMusicService(): MusicService {
  const fail = () =>
    Promise.reject(new MusicServiceError({ kind: 'token-expired' }));
  return {
    getSignInState: () => 'signed-out',
    onSignInStateChange: () => () => {},
    signIn: fail,
    signOut: fail,
    search: fail,
    getArtistAlbums: fail,
    getAlbumSongs: fail,
    getRelatedSongs: fail,
    getLibraryPlaylists: fail,
    getPlaylistSongs: fail,
    createPlaylist: fail,
    player: {
      play: fail,
      resume: fail,
      passOver() {},
      reorder() {},
      pause() {},
      stop() {},
      onChange: () => () => {},
    },
  };
}
