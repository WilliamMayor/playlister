import type { MusicFailure } from '../music/errors.ts';
import { type FailureWords, howLong } from '../ui/failureWords.ts';
import type { Mix } from './mix.ts';
import type { NewSongsSearch } from './mixStore.ts';

export const LOOKING = 'Finding new songs…';
export const SAME_ORDER = 'Your own songs are in the same order.';

/** To be spoken, after a search that found some but added none. */
export const NO_ROOM =
  'There’s no room for more, so your new songs haven’t changed.';

const NEEDS_MORE_OF_HERS = 'They need at least two of your own songs.';

/** To be spoken. */
export function addedWords(count: number): string {
  return `${count.toLocaleString('en-GB')} new song${count === 1 ? '' : 's'} added. ${SAME_ORDER}`;
}

/** After a search that added nothing. It has run out if there are or were some. */
export const noneWords = (hasRunOut: boolean) =>
  hasRunOut
    ? 'No more good matches, so none were added.'
    : 'No good matches found, so nothing was added.';

/** Goes beside the choice while it is ticked. A failure has its own message. */
export function searchWords(
  { hers, off, newIds }: Mix,
  search: NewSongsSearch,
): string | undefined {
  if (search.state === 'looking') return LOOKING;
  if (search.state === 'failed') return undefined;
  if (newIds.size > 0) return `${newIds.size.toLocaleString('en-GB')} added.`;
  if (hers.filter(({ id }) => !off.has(id)).length < 2) {
    return NEEDS_MORE_OF_HERS;
  }
  return search.state === 'done' ? noneWords(search.hasRunOut) : undefined;
}

/** What ticking or unticking the choice did, to be spoken. */
export function choiceWords(
  isOn: boolean,
  before: { mix: Mix; newSongs: NewSongsSearch },
  after: { mix: Mix; newSongs: NewSongsSearch },
): string | undefined {
  if (isOn) {
    return after.newSongs.state !== 'looking' && after.mix.newIds.size > 0
      ? addedWords(after.mix.newIds.size)
      : searchWords(after.mix, after.newSongs);
  }
  if (before.mix.newIds.size > 0) return `New songs taken out. ${SAME_ORDER}`;
  return before.newSongs.state === 'looking'
    ? 'Stopped looking for new songs.'
    : undefined;
}

/** Why there are no new songs, to go under a title that says so. */
export function notFoundWords(
  failure: MusicFailure,
): Omit<FailureWords, 'title'> {
  switch (failure.kind) {
    case 'offline':
      return {
        body: 'You seem to be offline. Your mix hasn’t changed. Try again when you’re back online.',
      };
    case 'rate-limited':
      return {
        body: `Apple is asking us to slow down. Your mix hasn’t changed. Wait ${howLong(failure)}, then try again.`,
        isInformation: true,
      };
    case 'signed-out':
      return {
        body: 'Apple signs you out every so often. Sign in again to add them. Your mix hasn’t changed.',
        isInformation: true,
      };
    case 'sign-in-cancelled':
      return {
        body: 'The sign-in window closed before it finished. Your mix hasn’t changed. Try again when you’re ready.',
        isInformation: true,
      };
    case 'no-subscription':
      return {
        body: 'This account has no Apple Music subscription. If you subscribe with a different Apple account, sign in with that one. Your mix hasn’t changed.',
      };
    case 'token-expired':
      return {
        body: 'Playlister can’t reach Apple Music. This is a problem with the site, not with your account. Please tell the person who runs Playlister.',
      };
    default:
      return {
        body: 'Something went wrong. Your mix hasn’t changed. Try again in a moment.',
      };
  }
}
