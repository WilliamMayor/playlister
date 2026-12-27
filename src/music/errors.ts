import type { SavedPlaylist, Song } from './types.ts';

/** Every way a MusicService call can fail, for screens to explain. */
export type MusicFailure =
  | { kind: 'offline' }
  | { kind: 'rate-limited'; retryAfterSeconds?: number }
  /** Never signed in, or the sign-in has expired. */
  | { kind: 'signed-out' }
  | { kind: 'sign-in-cancelled' }
  | { kind: 'no-subscription' }
  /** The site's own developer token has expired. Signing in again won't help. */
  | { kind: 'token-expired' }
  /** The playlist exists but only has some of the songs. */
  | {
      kind: 'partial-save';
      playlist: SavedPlaylist;
      saved: readonly Song[];
      unsaved: readonly Song[];
    }
  /**
   * The connection dropped mid-save, so the playlist may or may not exist.
   * Saving again could make a second one.
   */
  | { kind: 'save-unconfirmed' }
  /** Anything else. Put the original error in `cause`. */
  | { kind: 'unknown' };

/** What a MusicService method rejects with. Switch on `failure.kind`. */
export class MusicServiceError extends Error {
  override readonly name = 'MusicServiceError';
  readonly failure: MusicFailure;

  constructor(failure: MusicFailure, options?: ErrorOptions) {
    super(`Music service failure: ${failure.kind}`, options);
    this.failure = failure;
  }
}
