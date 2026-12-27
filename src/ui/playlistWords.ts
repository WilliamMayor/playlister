import type { PlaylistAdd } from '../picks/picksStore.ts';
import { count } from './words.ts';

type Added = Extract<PlaylistAdd, { state: 'added' }>;

/** A guess, because Apple doesn't say which. Add the full stop or colon. */
export function whyUnusable(songs: number): string {
  return songs === 1
    ? 'It may be a video, or a song that isn’t on Apple Music'
    : 'They may be videos, or songs that aren’t on Apple Music';
}

/** If any songs are unavailable, list them after the body. */
export function playlistAddedWords(result: Added): {
  title: string;
  body: string;
} {
  const { added, alreadyPicked, repeats, unavailable } = result;
  const { name } = result.playlist;
  if (added + alreadyPicked + unavailable.length === 0) {
    return { title: 'Nothing to add', body: `“${name}” has no songs in it.` };
  }
  const body: string[] = [];
  if (alreadyPicked > 0) {
    const were = alreadyPicked === 1 ? 'was' : 'were';
    body.push(
      `${alreadyPicked.toLocaleString('en-GB')} ${were} already in your picks.`,
    );
  }
  if (repeats > 0) {
    const were = repeats === 1 ? 'was' : 'were';
    body.push(`${count(repeats, 'repeat')} ${were} left out.`);
  }
  if (unavailable.length > 0) {
    body.push(
      `${unavailable.length.toLocaleString('en-GB')} can’t be used. ${whyUnusable(unavailable.length)}:`,
    );
  }
  return {
    title:
      added > 0
        ? `Added ${count(added, 'song')} from “${name}”`
        : `Nothing new to add from “${name}”`,
    body: body.join(' '),
  };
}
