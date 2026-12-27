import { type MusicFailure, MusicServiceError } from '../music/errors.ts';
import { waitInWords } from './words.ts';

export function failureFrom(error: unknown): MusicFailure {
  return error instanceof MusicServiceError
    ? error.failure
    : { kind: 'unknown' };
}

/** About her account or the site, so the message goes above everything. */
export function belongsAtTop({ kind }: { kind: string }): boolean {
  return [
    'signed-out',
    'no-subscription',
    'sign-in-cancelled',
    'token-expired',
  ].includes(kind);
}

/** Goes after "Wait". */
export function howLong({ retryAfterSeconds }: { retryAfterSeconds?: number }) {
  return retryAfterSeconds
    ? `about ${waitInWords(retryAfterSeconds)}`
    : 'a minute';
}

export interface FailureWords {
  title: string;
  body: string;
  /** Something she can put right by waiting or signing in, not a fault. */
  isInformation?: boolean;
}

/** What to say when music couldn't be loaded. */
export function failureWords(failure: MusicFailure): FailureWords {
  switch (failure.kind) {
    case 'offline':
      return {
        title: 'You’re offline',
        body: 'Your picks are safe. Try again when you’re back online.',
      };
    case 'rate-limited':
      return {
        title: 'Apple is asking us to slow down',
        body: `Your picks are safe. Wait ${howLong(failure)}, then try again.`,
        isInformation: true,
      };
    case 'signed-out':
      return {
        title: 'Please sign in again',
        body: 'Apple signs you out every so often. Your picks are safe and will be here when you’re back.',
        isInformation: true,
      };
    case 'no-subscription':
      return {
        title: 'This account has no Apple Music subscription',
        body: 'Playlister needs one for this. If you subscribe with a different Apple account, sign in with that one. Your picks are safe.',
      };
    case 'sign-in-cancelled':
      return {
        title: 'You’re not signed in',
        body: 'The sign-in window closed before it finished. Try again when you’re ready.',
        isInformation: true,
      };
    case 'token-expired':
      return {
        title: 'Playlister can’t reach Apple Music',
        body: 'This is a problem with the site, not with your account. Your picks are safe. Please tell the person who runs Playlister.',
      };
    default:
      return {
        title: 'Something went wrong',
        body: 'Your picks are safe. Try again in a moment.',
      };
  }
}

/** Follows "Not added." Empty when a message at the top explains it instead. */
export function notAddedReason(
  reason: MusicFailure | { kind: 'no-songs' },
): string {
  if (belongsAtTop(reason)) return '';
  switch (reason.kind) {
    case 'offline':
      return 'You seem to be offline.';
    case 'rate-limited':
      return `Apple is asking us to slow down. Try again in ${howLong(reason)}.`;
    case 'no-songs':
      return 'It has no songs we can use.';
    default:
      return 'Something went wrong.';
  }
}

/** Why a playlist wasn't added, unless a message at the top explains it. */
export function playlistNotAddedReason(failure: MusicFailure): string {
  switch (failure.kind) {
    case 'offline':
      return 'You seem to be offline. Your picks haven’t changed. Try again when you’re back online.';
    case 'rate-limited':
      return `Apple is asking us to slow down. Your picks haven’t changed. Wait ${howLong(failure)}, then try again.`;
    default:
      return 'Something went wrong. Your picks haven’t changed. Try again in a moment.';
  }
}
