import type { Song } from '../music/types.ts';
import { simplify } from '../shuffle/duplicates.ts';

type Place = 'title' | 'album';

export interface CoverLabel {
  in: Place;
  as: 'cover' | 'karaoke' | 'tribute';
}

/*
 * Apple doesn't say which songs are live or covers, so their titles are the only
 * clue. A song she wanted going missing is worse than one she didn't want
 * staying, so a word counts only where a label would be, and only if the words
 * around it also read like one.
 */

/** Where a song is labelled live, if it is. */
export function findLiveLabel(song: Song): Place | undefined {
  // As in "Oasis Live".
  const artist = `${simplify(song.artist)} `;
  const read = (words: string) =>
    saysLive(words) ||
    (words.startsWith(artist) && saysLive(words.slice(artist.length))) ||
    undefined;
  return findLabel(song, read)?.in;
}

/** How a song is labelled as somebody else's, if it is. Most covers aren't. */
export function findCoverLabel(song: Song): CoverLabel | undefined {
  return findLabel(song, readCover);
}

/** Checks the song's title first, then its album's. */
function findLabel<T>(
  { title, artist, albumTitle = '' }: Song,
  read: (words: string, isAlbumName: boolean) => T | undefined,
): { in: Place; as: T } | undefined {
  const song = splitTitle(title, /\s[-–—]+|[-–—]+\s/);
  for (const label of song.labels) {
    const as = read(label, false);
    if (as) return { in: 'title', as };
  }
  const album = splitTitle(albumTitle, /\s[-–—]+|[-–—]+\s|:\s/);
  // One named after its artist or this song, as a single is, says nothing about
  // the recording.
  const isNamedAfter = [song.name, simplify(artist)].includes(album.name);
  const as =
    (isNamedAfter ? undefined : read(album.name, true)) ??
    album.labels.map((label) => read(label, false)).find(Boolean);
  return as && { in: 'album', as };
}

/**
 * Labels are what is in brackets, or after a separator. A title that is nothing
 * but a label is just a title. All are simplified.
 */
function splitTitle(
  title: string,
  separator: RegExp,
): { name: string; labels: string[] } {
  let outside = '';
  const inBrackets: string[] = [];
  let depth = 0;
  // NFKC turns the wide brackets of Asian releases into ordinary ones.
  for (const part of title.normalize('NFKC').split(/([()[\]])/)) {
    if (part === '(' || part === '[') depth++;
    else if (part === ')' || part === ']') depth = Math.max(0, depth - 1);
    else if (depth > 0) inBrackets.push(part);
    else outside += part;
  }
  const [name = '', ...labels] = [...outside.split(separator), ...inBrackets]
    .map((text) => simplify(text.replaceAll('@', ' at ')))
    .filter(Boolean);
  return { name, labels };
}

/** Words that can sit beside "live" and leave it a label. */
const VERSION_WORDS = new Set(
  `live the version versions acoustic unplugged session sessions recording
  recordings recorded performance concert concerts tour set take demo mix remix
  edit extended full original instrumental bonus track tracks single album ep lp
  vol volume disc cd remaster remastered digital digitally mono stereo studio
  video audio deluxe expanded anniversary edition`.split(/\s+/),
);
const LIVE_PHRASE =
  /\b(ao vivo|en vivo|en directo|recorded live|live (lounge|sessions?|versions?|recordings?|performances?|concerts?|broadcasts?|albums?))\b/;
/** "Live at Leeds", but not "The World We Live in Now" or "Live in the Moment". */
const LIVE_SOMEWHERE =
  /(?<!\b(i|we|you|they|people|who|to|can|cant|dont|could|would|will|must|ill|well|let|long) )\blive (at|from|in|on) (?!(me|my|you|your|our|us|love|peace|harmony|fear|sin|forever|and|day|the (moment|now|past|present|future|dark|light|sun|sunshine))\b)/;

function saysLive(words: string): boolean {
  const all = words.split(' ');
  return (
    LIVE_PHRASE.test(words) ||
    LIVE_SOMEWHERE.test(words) ||
    (all.includes('live') &&
      all.every(
        (word) => VERSION_WORDS.has(word) || /^\d+(st|nd|rd|th|s)?$/.test(word),
      ))
  );
}

const KARAOKE_VERSION =
  /^karaoke$|\bkaraoke (versions?|tracks?|instrumentals?|mix|edit|in the style|originally|made famous)\b/;
/** Alone, it could be the album's name. */
const KARAOKE_ALBUM = /\S karaoke\b|\bkaraoke \S/;
const TRIBUTE =
  /\btribute (versions?|album)\b|\btribute to (?!(my|our|you|your|a)\b)|\S tribute$/;
const ORIGINAL_ARTIST =
  /\b(originally (performed|recorded|sung) by|made famous by|in the style of)\b/;
const COVER_VERSION =
  /\bcovers? (versions?|album|record|songs|ep|vol|volume)\b/;
/** "Piano Covers", but not "Under the Covers". */
const COVERS =
  /^covers$|(?<!\b(the|under|between|my|your|our|his|her|and|album|book|magazine)) covers$/;
/** "Oasis Cover", but not "Run for Cover". */
const COVER =
  /^cover$|(?<!\b(the|an?|under|take|for|my|your|our|his|her|and|to|no|deep|break|blown|snow|cloud|album|book|magazine)) cover$/;
/** "Cover of Oasis", but not "Under Cover of Darkness". */
const COVER_OF = /(?<!\bunder )\bcover (by|of) (?!(the )?(darkness|night)\b)/;

/** An album's name has to be clearer than a label does. */
function readCover(
  words: string,
  isAlbumName: boolean,
): CoverLabel['as'] | undefined {
  if ((isAlbumName ? KARAOKE_ALBUM : KARAOKE_VERSION).test(words)) {
    return 'karaoke';
  }
  if (TRIBUTE.test(words) || (words === 'tribute' && !isAlbumName)) {
    return 'tribute';
  }
  const isCover =
    [ORIGINAL_ARTIST, COVER_VERSION, COVERS].some((label) =>
      label.test(words),
    ) ||
    (!isAlbumName && (COVER.test(words) || COVER_OF.test(words)));
  return isCover ? 'cover' : undefined;
}
