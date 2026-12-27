import type { Song } from '../music/types.ts';
import { simplify } from '../shuffle/duplicates.ts';

type Place = 'title' | 'album';

/** Simplified text, whole and split at its commas, slashes and so on. */
interface Words {
  all: string;
  parts: string[];
}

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
  const read = ({ all, parts }: Words) =>
    saysLive(all) ||
    (all.startsWith(artist) && saysLive(all.slice(artist.length))) ||
    // As in "Live, Paris 1977", but not "Live, Laugh, Love".
    (!parts.some((part) => MOTTO.test(part)) && parts.some(saysLive)) ||
    undefined;
  return findLabel(song, read)?.in;
}

/** How a song is labelled as somebody else's, if it is. Most covers aren't. */
export function findCoverLabel(song: Song): CoverLabel | undefined {
  return findLabel(song, ({ all }, isAlbumName) => readCover(all, isAlbumName));
}

/** Checks the song's title first, then its album's. */
function findLabel<T>(
  { title, artist, albumTitle = '' }: Song,
  read: (words: Words, isAlbumName: boolean) => T | undefined,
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
    (isNamedAfter ? undefined : read({ all: album.name, parts: [] }, true)) ??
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
): { name: string; labels: Words[] } {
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
  const [name, ...labels] = [...outside.split(separator), ...inBrackets]
    .map((text) => ({
      all: simplify(text.replaceAll('@', ' at ')),
      parts: text.split(/[,/;:|]|\s[-–—]+\s/).map(simplify),
    }))
    .filter(({ all }) => all);
  return { name: name?.all ?? '', labels };
}

/** Words that can sit beside "live" and leave it a label. */
const VERSION_WORDS = new Set(
  `live the and version versions acoustic unplugged session sessions recording
  recordings recorded performance concert concerts tour set take demo mix remix
  edit extended full original instrumental bonus track tracks single album ep lp
  vol volume disc cd remaster remastered digital digitally mono stereo studio
  video audio deluxe expanded anniversary edition medley jam duet stream
  bootleg`.split(/\s+/),
);
const LIVE_PHRASE =
  /\b(ao vivo|en vivo|en directo|recorded live|live(19|20)\d\d|live (aid|lounge|sessions?|versions?|recordings?|performances?|concerts?|broadcasts?|albums?))\b/;
/** "Live at Leeds", but not "The World We Live in Now" or "Live in the Moment". */
const LIVE_SOMEWHERE =
  /(?<!\b(i|we|you|they|people|who|to|can|cant|dont|could|would|will|must|ill|well|let|long) )\blive ((at|from) (?!(me|my|you|your|our|us|peace|day)\b)|(in|on) (?!(me|my|you|your|our|us|love|peace|harmony|fear|sin|forever|and|day|the (moment|now|past|present|future|dark|light|sun|sunshine))\b)|with (?!(me|my|you|your|our|us|it|this|that|myself|yourself|a|or|and|out|love|fear)\b))/;
/** "Live Radio Edit", but not "Live Your Life Remix". */
const LIVE_KIND_OF_VERSION =
  /^live (?!(and|or|your|my|our|his|her|a|it|for|forever|like|life|love|laugh|free|fast|wire|while|without|through|to|out|up|now|young|again|more|this|that)\b).+ (versions?|edit|mix|remix|session|take|medley|set|tour)( \d+)?$/;
/** What comes before "live" when it means being alive, as in "Reasons to Live". */
const BEING_ALIVE =
  /\b(where|how)\b|\blet \w+$|\b(i|we|you|they|he|she|it|me|us|him|her|them|people|who|to|can|cant|dont|could|would|will|must|may|might|shall|should|ill|well|youll|theyll|gonna|wanna|let|long|and|or|not|never|always|still|love|laugh|learn|die|pray)$/;
/** One part of a saying, such as "Live, Laugh, Love". */
const MOTTO = /^((and|love|laugh|learn|die|dream|pray|let live)( |$))+$/;
/** Comes before the names of guests. */
const GUESTS = /^(feat|ft|featuring)$/;

function saysLive(words: string): boolean {
  if (
    LIVE_PHRASE.test(words) ||
    LIVE_SOMEWHERE.test(words) ||
    LIVE_KIND_OF_VERSION.test(words)
  ) {
    return true;
  }
  // As in "Live 1977" or "Wembley Live 1977".
  const all = words.split(' ');
  const at = all.lastIndexOf('live');
  const before = all.slice(0, at);
  const after = all.slice(at + 1);
  // Guests say nothing about the recording, as in "Live feat. Stevie".
  const guestsAt = after.findIndex((word) => GUESTS.test(word));
  const version = guestsAt < 0 ? after : after.slice(0, guestsAt);
  return (
    at >= 0 &&
    version.every(isVersionWord) &&
    (before.every(isVersionWord) || !BEING_ALIVE.test(before.join(' ')))
  );
}

function isVersionWord(word: string): boolean {
  return VERSION_WORDS.has(word) || /^\d+(st|nd|rd|th|s)?$/.test(word);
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
