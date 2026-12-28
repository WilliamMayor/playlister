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
 * Keeps the first copy of each song. Songs match if they share an ISRC, or a
 * title and artist once remaster labels are ignored. Two songs that each match
 * a third count as copies too, so the order they were added in doesn't matter.
 *
 * The exception is matching songs that one album shows to be different, such as
 * two called "Interlude". Those are all kept, in place of any other copies.
 */
export function removeDuplicates(songs: readonly Song[]): DistinctSongs {
  const keyed = songs.map((song) => ({ song, keys: getKeys(song) }));
  /** Each key, with every key it is linked to by a song that has both. */
  const linked = new Map<string, ReadonlySet<string>>();
  for (const { keys } of keyed) {
    const all = new Set(keys.flatMap((key) => [...(linked.get(key) ?? [key])]));
    for (const key of all) linked.set(key, all);
  }

  const matches = new Map<ReadonlySet<string>, Song[]>();
  const grouped = keyed.map(({ song, keys: [key] }) => {
    const group = key === undefined ? undefined : linked.get(key);
    // With nothing to compare, a song matches no other.
    if (!group) return { song, copies: [song] };
    const copies = matches.get(group) ?? [];
    matches.set(group, copies);
    copies.push(song);
    return { song, copies };
  });
  const kept = new Map(
    [...matches.values()].map((copies) => [copies, chooseKept(copies)]),
  );

  const result: DistinctSongs = { songs: [], duplicates: [] };
  const placed = new Set<Song>();
  for (const { song, copies } of grouped) {
    const choices = kept.get(copies) ?? copies;
    const duplicateOf =
      choices.find((choice) => isSameRecording(choice, song)) ?? choices[0];
    // The same song can be in the list twice.
    if (duplicateOf && (!choices.includes(song) || placed.has(song))) {
      result.duplicates.push({ song, duplicateOf });
    } else {
      placed.add(song);
      result.songs.push(song);
    }
  }
  return result;
}

/**
 * Takes songs that match. Usually keeps the first, but if an album has several
 * that differ, keeps those from the album with the most.
 */
function chooseKept(copies: readonly Song[]): readonly Song[] {
  let kept = copies.slice(0, 1);
  const byAlbum = new Map<string, Song[]>();
  for (const song of copies) {
    // Without all of these, nothing shows it to be a different song.
    if (!song.albumId || !song.trackNumber || !isrcOf(song)) continue;
    const different = byAlbum.get(song.albumId) ?? [];
    byAlbum.set(song.albumId, different);
    if (different.every((other) => areDifferentTracks(song, other))) {
      different.push(song);
    }
  }
  for (const different of byAlbum.values()) {
    if (different.length > kept.length) kept = different;
  }
  return kept;
}

/** For two songs on one album that both have a track number and an ISRC. */
function areDifferentTracks(a: Song, b: Song): boolean {
  if (isSameRecording(a, b)) return false;
  if (a.trackNumber !== b.trackNumber) return true;
  // If either disc number is missing, they could be in the same place.
  return Boolean(a.discNumber && b.discNumber && a.discNumber !== b.discNumber);
}

function isSameRecording(a: Song, b: Song): boolean {
  const isrc = isrcOf(a);
  return isrc !== '' && isrc === isrcOf(b);
}

/** However it is written. Empty if there is none. */
function isrcOf({ isrc = '' }: Song): string {
  return isrc.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function getKeys(song: Song): string[] {
  const keys: string[] = [];
  const code = isrcOf(song);
  if (code) keys.push(`isrc:${code}`);
  const name = simplify(withoutRemasterLabels(song.title));
  if (name) {
    keys.push(`title:${JSON.stringify([name, simplify(song.artist)])}`);
  }
  return keys;
}

/** Ignores case, accents and punctuation, which vary between releases. */
export function simplify(text: string): string {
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
  const words =
    label
      .toLowerCase()
      .replace(/\bre-master/g, 'remaster')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    words.some((word) => /^remaster(ed)?$/.test(word)) &&
    words.every((word) =>
      /^(remaster(ed)?|digital(ly)?|new|album|lp|version|edition|anniversary|mono|stereo|bit|\d+(st|nd|rd|th|bit)?)$/.test(
        word,
      ),
    )
  );
}
