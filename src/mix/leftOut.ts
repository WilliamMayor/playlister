import type { Song } from '../music/types.ts';
import type { ShuffleMethod } from '../shuffle/shuffle.ts';
import { count } from '../ui/words.ts';
import { findCoverLabel, findLiveLabel } from './labels.ts';
import {
  describeRepeat,
  hasTooFew,
  type LeaveOut,
  type Mix,
  tooFewOnWords,
} from './mix.ts';
import { SAME_ORDER } from './newSongsWords.ts';

type Choice = keyof LeaveOut;

/**
 * How many songs a choice takes out. One labelled both ways is listed only as
 * live, but either choice would have taken it out.
 */
export function countLeftOut(
  { live, covers, leaveOut }: Mix,
  choice: Choice,
): number {
  if (!leaveOut[choice]) return 0;
  if (choice === 'live') return live.length;
  return covers.length + live.filter(findCoverLabel).length;
}

export interface LeftOutGroup {
  key: keyof Mix;
  name: string;
  lines: readonly { id: string; text: string }[];
}

/** Every song left out, once each, with why. */
export function leftOutGroups(mix: Mix): LeftOutGroup[] {
  const groups: LeftOutGroup[] = [
    {
      key: 'live',
      name: 'Live recordings',
      lines: mix.live.map((song) => ({
        id: song.id,
        text: describeLive(song),
      })),
    },
    {
      key: 'covers',
      name: 'Covers',
      lines: mix.covers.map((song) => ({
        id: song.id,
        text: describeCover(song),
      })),
    },
    {
      key: 'duplicates',
      name: 'Repeats',
      lines: mix.duplicates.map((duplicate) => ({
        id: duplicate.song.id,
        text: describeRepeat(duplicate),
      })),
    },
  ];
  return groups.filter(({ lines }) => lines.length > 0);
}

function describeLive(song: Song): string {
  return findLiveLabel(song) === 'album'
    ? `“${song.title}” is on ${song.albumTitle}, an album labelled live.`
    : `“${song.title}” is labelled live in its title.`;
}

function describeCover(song: Song): string {
  const label = findCoverLabel(song);
  const kind = label?.as ?? 'cover';
  if (label?.in === 'album') {
    const words = { cover: 'covers', karaoke: 'karaoke', tribute: 'a tribute' };
    return `“${song.title}” is on ${song.albumTitle}, an album labelled as ${words[kind]}.`;
  }
  const words = { cover: 'a cover', karaoke: 'karaoke', tribute: 'a tribute' };
  return `“${song.title}” is labelled as ${words[kind]} in its title.`;
}

export function leftOutHeading(mix: Mix): string {
  const { live, covers, duplicates } = mix;
  const byChoice = live.length + covers.length;
  return byChoice === 0
    ? `${count(duplicates.length, 'repeat')} left out`
    : `${count(byChoice + duplicates.length, 'song')} left out`;
}

/** For a mix with too few songs. */
export function tooFewWords(mix: Mix): { title: string; body: string } {
  const [left] = mix.songs;
  const reasons = [
    countLeftOut(mix, 'live') > 0 && 'live recordings',
    countLeftOut(mix, 'covers') > 0 && 'covers',
    mix.duplicates.length > 0 && 'repeats',
  ].filter((reason) => reason !== false);
  const list = new Intl.ListFormat('en-GB').format(reasons);
  return {
    title: left ? `Only “${left.title}” is left` : 'No songs are left',
    body: `That’s after leaving out ${list}. A mix needs at least two songs. Untick a choice below, or add more music.`,
  };
}

/** What a choice did, to be spoken. Empty if the screen's message says it. */
export function describeChoice(
  choice: Choice,
  before: Mix,
  after: Mix,
): string {
  const words: string[] = [];
  const total = countLeftOut(after, choice);
  const isLive = choice === 'live';
  const isTooFew = hasTooFew(after);
  if (after.leaveOut[choice]) {
    if (total === 0) {
      words.push(
        `None of ${whoseSongs(after)} songs are labelled ${isLive ? 'live' : 'as covers'}.`,
      );
    } else if (!isTooFew) {
      const noun = isLive ? 'live recording' : 'cover';
      words.push(`${count(total, noun)} left out.`);
    }
  } else if (!isTooFew) {
    const taken = new Set(before[choice].map(({ id }) => id));
    if (after.songs.some(({ id }) => taken.has(id))) {
      words.push(`${isLive ? 'Live recordings' : 'Covers'} are back in.`);
    }
  }
  if (!isTooFew) {
    words.push(
      after.songs === before.songs
        ? 'The order hasn’t changed.'
        : after.hers === before.hers
          ? SAME_ORDER
          : shuffledAgain(after),
    );
  }
  return words.join(' ');
}

/** New songs aren't counted as left out, so then it is only about hers. */
export const whoseSongs = ({ newIds }: Mix) =>
  newIds.size > 0 ? 'your' : 'these';

/** The choices in use, for when they are folded away. */
export function describeOptions(
  { live, covers }: LeaveOut,
  method: ShuffleMethod,
): string {
  const left =
    [live && 'live recordings', covers && 'covers']
      .filter(Boolean)
      .join(' and ') || 'nothing';
  return `${method === 'random' ? 'Completely random' : 'Spread out'}, ${left} left out`;
}

export function shuffledAgain(mix: Mix): string {
  const words = `Shuffled again, ${count(mix.on.length, 'song')}.`;
  const tooFew = tooFewOnWords(mix);
  return tooFew ? `${words} ${tooFew}` : words;
}
