import { whyUnusable } from '../ui/playlistWords.ts';
import { count } from '../ui/words.ts';
import type { Reshuffle } from './reshuffleStore.ts';

type TooFew = Extract<Reshuffle, { state: 'too-few' }>;
type Done = Extract<Reshuffle, { state: 'done' }>;

/** Why a playlist can't make a mix. If any songs are unavailable, list them. */
export function tooFewWords({
  usable,
  unavailable,
}: Pick<TooFew, 'usable' | 'unavailable'>): string {
  return `${reason()} Your picks haven’t changed.`;

  function reason(): string {
    const gone = unavailable.length;
    const needsTwo = 'and a mix needs at least two.';
    if (usable + gone === 0) return 'It has no songs in it.';
    if (usable === 0) {
      const none =
        gone === 1
          ? 'Its only song can’t be used.'
          : 'None of its songs can be used.';
      return `${none} ${whyUnusable(gone)}.`;
    }
    if (usable > 1) {
      const also = gone > 0 ? ' and songs that can’t be used,' : '';
      return `Without repeats${also} it has only one song, ${needsTwo}`;
    }
    return gone > 0
      ? `Only one of its songs can be used, ${needsTwo}`
      : `It has only one song, ${needsTwo}`;
  }
}

/** What to say beside the new mix. Undefined if every song is in it. */
export function leftOutWords({
  playlist,
  repeats,
  unavailable,
}: Pick<Done, 'playlist' | 'repeats' | 'unavailable'>):
  | { title: string; body: string }
  | undefined {
  const were = repeats === 1 ? 'was' : 'were';
  const gone = unavailable.length;
  if (gone > 0) {
    const also =
      repeats > 0 ? ` ${count(repeats, 'repeat')} ${were} also left out.` : '';
    return {
      title: `${count(gone, 'song')} can’t be used`,
      body: `${whyUnusable(gone)}.${also}`,
    };
  }
  if (repeats === 0) return undefined;
  const which = repeats === 1 ? 'the same song' : 'some songs';
  return {
    title: `${count(repeats, 'repeat')} ${were} left out`,
    body: `“${playlist.name}” has ${which} more than once.`,
  };
}
