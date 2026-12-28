import type { Song } from '../music/types.ts';
import { removeDuplicates } from '../shuffle/duplicates.ts';
import { groupByAlbum } from '../shuffle/shuffle.ts';

/** Hues. A song with no known album has none, and is drawn in grey. */
export interface PickColours {
  /** One for each bar of the strip, with each album's songs together. */
  bars: (number | undefined)[];
  /** By song ID. */
  songs: ReadonlyMap<string, number>;
  /** By album ID. */
  albums: ReadonlyMap<string, number>;
}

/** Takes the picks in the order added. Leaves out repeats, as the shuffle does. */
export function colourPicks(picked: readonly Song[]): PickColours {
  const groups = groupByAlbum(removeDuplicates(picked).songs);
  return colourAlbums(groups.map((group) => group.songs));
}

export const hasAlbum = ({ albumId, albumTitle }: Song) =>
  Boolean(albumId || albumTitle);

/**
 * Takes each album's songs, with a song that has no album on its own. An empty
 * list stands for an album, and uses up a colour.
 */
export function colourAlbums(
  groups: readonly (readonly Song[])[],
): PickColours {
  const bars: (number | undefined)[] = [];
  const songs = new Map<string, number>();
  const albums = new Map<string, number>();
  let used = 0;
  for (const group of groups) {
    const isAlbum = group.length === 0 || group.some(hasAlbum);
    const hue = isAlbum ? (200 + 137.5 * used++) % 360 : undefined;
    for (const { id, albumId } of group) {
      bars.push(hue);
      if (hue === undefined) continue;
      songs.set(id, hue);
      if (albumId) albums.set(albumId, hue);
    }
  }
  return { bars, songs, albums };
}

/**
 * For a cover that isn't in her picks. Turned by the same angle as her picks'
 * colours, because an artist's albums often have IDs a few apart.
 */
export function hueFromId(id: string): number {
  return (numberFromId(id) * 137.5) % 360;
}

/** Spreads similar IDs out, and never changes for the same one. */
export function numberFromId(id: string): number {
  let hash = 0;
  for (const character of id) {
    hash = (Math.imul(hash, 31) + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash;
}
