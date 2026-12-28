import { howLong } from '../ui/failureWords.ts';
import { count } from '../ui/words.ts';
import type { PlayerMessage } from './playerStore.ts';

export interface PlayerWords {
  title?: string;
  body: string;
  /** Not a fault. */
  isInformation?: boolean;
}

/** What the player says, in place of its controls or above them. */
export function playerWords(message: PlayerMessage): PlayerWords {
  switch (message.kind) {
    case 'skipped': {
      const { titles } = message;
      return {
        body:
          titles.length === 1
            ? `“${titles[0]}” can’t be played, so it was skipped.`
            : `${count(titles.length, 'song')} can’t be played, so they were skipped.`,
        isInformation: true,
      };
    }
    case 'none-playable':
      return {
        title: 'None of these songs can be played here',
        body: 'You can still save the playlist and try it in the Music app.',
      };
    case 'blocked':
      return {
        title: 'Press Play once more',
        body: 'Your browser stopped the music from starting.',
        isInformation: true,
      };
    case 'away':
      return {
        title: 'The music stopped while you were away',
        body: 'To keep listening with the phone locked, save the playlist and play it in the Music app.',
        isInformation: true,
      };
    case 'failed':
      return failedWords(message);
  }
}

function failedWords({
  failure,
}: Extract<PlayerMessage, { kind: 'failed' }>): PlayerWords {
  const stopped = 'The music stopped';
  switch (failure.kind) {
    case 'signed-out':
      return {
        title: 'Please sign in again',
        body: 'Apple signs you out every so often. Sign in to keep listening. Your mix is still here.',
        isInformation: true,
      };
    case 'no-subscription':
      return {
        title: 'This account has no Apple Music subscription',
        body: 'Songs only play in full with one. If you subscribe with a different Apple account, sign in with that one. Your mix is still here.',
      };
    case 'unsupported-browser':
      return {
        title: 'This browser can’t play the songs',
        body: 'Try the latest Chrome, Edge, Firefox or Safari. You can still save the playlist and play it in the Music app.',
      };
    case 'offline':
      return {
        title: stopped,
        body: 'You seem to be offline. Your mix is still here. Try again when you’re back online.',
      };
    case 'rate-limited':
      return {
        title: 'Apple is asking us to slow down',
        body: `Your mix is still here. Wait ${howLong(failure)}, then try again.`,
        isInformation: true,
      };
    case 'token-expired':
      return {
        title: 'Playlister can’t reach Apple Music',
        body: 'This is a problem with the site, not with your account. Your mix is still here. Please tell the person who runs Playlister.',
      };
    case 'other-device':
      return {
        title: stopped,
        body: 'It may be playing on another device. Stop it there, then try again.',
      };
    default:
      return {
        title: stopped,
        body: 'Something went wrong. Your mix is still here. Try again, or save the playlist and play it in the Music app.',
      };
  }
}
