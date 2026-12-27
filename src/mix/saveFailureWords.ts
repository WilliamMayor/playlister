import { type FailureWords, howLong } from '../ui/failureWords.ts';
import type { SaveFailure } from './mixStore.ts';

/** What to say when a playlist wasn't saved, or may not have been. */
export function saveFailureWords(failure: SaveFailure): FailureWords {
  const title = 'Your playlist wasn’t saved';
  switch (failure.kind) {
    case 'offline':
      return {
        title,
        body: 'You seem to be offline. This mix and its name are still here, so you can save again when you’re back online.',
      };
    case 'rate-limited':
      return {
        title,
        body: `Apple is asking us to slow down. Wait ${howLong(failure)}, then save again. This mix and its name are still here.`,
      };
    case 'no-subscription':
      return {
        title,
        body: 'This account has no Apple Music subscription, and Playlister needs one to save. If you subscribe with a different Apple account, sign in with that one. This mix and its name will still be here.',
      };
    case 'signed-out':
      return {
        title,
        body: 'Apple signs you out every so often. Sign in again, then save. This mix and its name will still be here.',
      };
    case 'token-expired':
      return {
        title,
        body: 'Playlister can’t reach Apple Music. This is a problem with the site, not with your account. Please tell the person who runs Playlister. This mix and its name are still here.',
      };
    case 'save-unconfirmed':
      return {
        title: 'We can’t tell if that saved',
        body: `The connection dropped partway. Look for “${failure.name}” in the Music app before you save again, or you could end up with two.`,
      };
    case 'partial-save':
      return {
        title: `We could only confirm the first ${failure.saved.toLocaleString('en-GB')} of ${failure.total.toLocaleString('en-GB')} songs`,
        body: `“${failure.name}” is on Apple Music but may stop early. Save again to make a complete playlist called “${failure.nextName}”, then delete the first one in the Music app.`,
      };
    default:
      return {
        title,
        body: 'Something went wrong. This mix and its name are still here, so you can save again.',
      };
  }
}
