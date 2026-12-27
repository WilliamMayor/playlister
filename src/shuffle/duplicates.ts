import type { Song } from '../music/types.ts';

export interface Duplicate {
  /** The song that was left out. */
  song: Song;
  /** The song that was kept in its place. */
  duplicateOf: Song;
}

export interface DistinctSongs {
  songs: Song[];
  duplicates: Duplicate[];
}

/**
 * Keeps the first copy of each recording. Songs match if they share an ISRC, or
 * a title and artist once remaster labels are ignored.
 */
export function removeDuplicates(songs: readonly Song[]): DistinctSongs {
  const kept = new Map<string, Song>();
  const result: DistinctSongs = { songs: [], duplicates: [] };
  for (const song of songs) {
    const keys = getKeys(song);
    const match = keys.map((key) => kept.get(key)).find(Boolean);
    if (match) {
      result.duplicates.push({ song, duplicateOf: match });
    } else {
      for (const key of keys) kept.set(key, song);
      result.songs.push(song);
    }
  }
  return result;
}

function getKeys({ isrc, title, artist }: Song): string[] {
  const keys: string[] = [];
  const code = isrc?.replace(/[^a-z0-9]/gi, '').toUpperCase();
  if (code) keys.push(`isrc:${code}`);
  const name = simplify(withoutRemasterLabels(title));
  if (name) keys.push(`title:${JSON.stringify([name, simplify(artist)])}`);
  return keys;
}

/** Ignores case, accents and punctuation, which vary between releases. */
function simplify(text: string): string {
  const lower = text.trim().toLowerCase();
  const simple = lower
    .normalize('NFKD')
    // Latin accents only: in other scripts, marks can change the word.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/['’‘`]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
  // Some titles are all punctuation, such as "÷".
  return simple || lower;
}

function withoutRemasterLabels(title: string): string {
  const [name = '', ...suffixes] = title
    .replace(/[([]([^()[\]]*)[)\]]/g, (label, words) =>
      isRemasterLabel(words) ? '' : label,
    )
    .split(/\s[-–—]\s/);
  const others = suffixes.filter((suffix) => !isRemasterLabel(suffix));
  // A title that is nothing but a label is just a title.
  return [name, ...others].join(' - ').trim() || title;
}

/**
 * True only if every word is about remastering, so that "Live / Remastered" and
 * "2011 Remix" still count as different versions.
 */
function isRemasterLabel(label: string): boolean {
  const words = label.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    words.some((word) => /^remaster(ed)?$/.test(word)) &&
    words.every((word) =>
      /^(remaster(ed)?|digital(ly)?|version|edition|anniversary|mono|stereo|\d+(st|nd|rd|th)?)$/.test(
        word,
      ),
    )
  );
}
