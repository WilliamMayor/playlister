import type { Album, Song } from '../music/types.ts';
import { count } from '../ui/words.ts';

export interface PickedPlaylist {
  id: string;
  name: string;
}

export interface Pick {
  song: Song;
  /** Set when it was added as part of a playlist. */
  playlist?: PickedPlaylist;
  /** Turned off in the mix. It is still one of her picks. */
  isOff?: boolean;
}

/** An album whose songs have been fetched, so its true size is known. */
export interface KnownAlbum {
  title: string;
  /** Only songs that can be played. */
  songIds: readonly string[];
  /** Titles of the songs that can't. Missing if there are none. */
  unplayable?: readonly string[];
}

export interface Picks {
  /** In the order added. No song ID appears twice. */
  items: readonly Pick[];
  /** By album ID. */
  albums: ReadonlyMap<string, KnownAlbum>;
}

export const noPicks: Picks = { items: [], albums: new Map() };

/** Songs already picked stay where they are. Unavailable ones are left out. */
export function addSongs(
  picks: Picks,
  songs: readonly Song[],
  playlist?: PickedPlaylist,
): Picks {
  const picked = pickedIds(picks);
  const added: Pick[] = [];
  for (const song of songs) {
    if (song.unavailable || picked.has(song.id)) continue;
    picked.add(song.id);
    added.push(playlist ? { song, playlist } : { song });
  }
  if (added.length === 0) return picks;
  return { ...picks, items: [...picks.items, ...added] };
}

export function removeSongs(picks: Picks, songIds: Iterable<string>): Picks {
  const removed = new Set(songIds);
  return {
    ...picks,
    items: picks.items.filter(({ song }) => !removed.has(song.id)),
  };
}

export function setOff(
  picks: Picks,
  songIds: Iterable<string>,
  isOff: boolean,
): Picks {
  const changed = new Set(songIds);
  return {
    ...picks,
    items: picks.items.map((pick) =>
      changed.has(pick.song.id) ? { ...pick, isOff } : pick,
    ),
  };
}

export function pickedIds(picks: Picks): Set<string> {
  return new Set(picks.items.map(({ song }) => song.id));
}

/** Apple doesn't always give a song's album ID, and the shuffle needs it. */
export function withAlbum(album: Album, songs: readonly Song[]): Song[] {
  return songs.map((song) => ({
    ...song,
    albumId: album.id,
    albumTitle: song.albumTitle ?? album.title,
  }));
}

/** Remembers which songs an album really has. */
export function learnAlbum(
  picks: Picks,
  album: Album,
  songs: readonly Song[],
): Picks {
  const playable = songs.filter(({ unavailable }) => !unavailable);
  const unplayable = songs
    .filter(({ unavailable }) => unavailable)
    .map(({ title }) => title);
  const known: KnownAlbum = {
    title: album.title,
    songIds: [...new Set(playable.map(({ id }) => id))],
    ...(unplayable.length > 0 && { unplayable }),
  };
  return { ...picks, albums: new Map(picks.albums).set(album.id, known) };
}

export interface AlbumStatus {
  state: 'none' | 'some' | 'all';
  picked: number;
  /** Leaves out songs that can't be played, once its songs are known. */
  total: number | undefined;
  /** Titles of the songs that can't be played, if it is known to have any. */
  unplayable: readonly string[] | undefined;
}

export function albumStatus(picks: Picks, album: Album): AlbumStatus {
  const picked = pickedSongsOnAlbum(picks, album.id).length;
  const known = picks.albums.get(album.id);
  const total = known?.songIds.length ?? album.trackCount;
  const unplayable = known?.unplayable;
  if (picked === 0) return { state: 'none', picked, total, unplayable };
  const all = total !== undefined && picked >= total;
  return { state: all ? 'all' : 'some', picked, total, unplayable };
}

export function pickedSongsOnAlbum(picks: Picks, albumId: string): string[] {
  const known = picks.albums.get(albumId);
  if (known) {
    const picked = pickedIds(picks);
    return known.songIds.filter((id) => picked.has(id));
  }
  return picks.items
    .filter(({ song }) => song.albumId === albumId)
    .map(({ song }) => song.id);
}

/** Songs added together, for showing and removing as one. */
export interface PickRow {
  key: string;
  name: string;
  detail: string;
  songs: readonly Song[];
  isPlaylist: boolean;
  /**
   * Titles left out of an album because they can't be played. Empty until the
   * rest of it is picked.
   */
  unplayable: readonly string[];
}

/** Also chooses the playlist's drawn cover. */
export const playlistKey = ({ id }: { id: string }) => `playlist ${id}`;

export function pickRows(picks: Picks): PickRow[] {
  const groups = new Map<string, Pick[]>();
  for (const pick of picks.items) {
    const { song, playlist } = pick;
    const key = playlist
      ? playlistKey(playlist)
      : song.albumId
        ? `album ${song.albumId}`
        : `song ${song.id}`;
    const group = groups.get(key);
    if (group) group.push(pick);
    else groups.set(key, [pick]);
  }
  return [...groups].flatMap(([key, group]) => {
    const [first] = group;
    if (!first) return [];
    const songs = group.map(({ song }) => song);
    const isPlaylist = first.playlist !== undefined;
    return [{ key, songs, isPlaylist, ...describe(picks, first, songs) }];
  });
}

function describe(picks: Picks, first: Pick, songs: readonly Song[]) {
  const songCount = count(songs.length, 'song');
  const { song, playlist } = first;
  if (playlist) {
    return {
      name: playlist.name,
      detail: `Playlist · ${songCount}`,
      unplayable: [],
    };
  }
  const albumId = song.albumId ?? '';
  const known = picks.albums.get(albumId);
  const total = known?.songIds.length;
  // Some of the album may be in a playlist's row.
  const unplayable =
    known?.unplayable &&
    pickedSongsOnAlbum(picks, albumId).length === known.songIds.length
      ? known.unplayable
      : [];
  if (songs.length === 1) {
    const detail = `${songCount} · ${song.artist}`;
    return { name: song.title, detail, unplayable };
  }
  return {
    name: known?.title ?? song.albumTitle ?? song.title,
    detail:
      total === undefined
        ? songCount
        : songs.length >= total
          ? known?.unplayable
            ? songCount
            : `Whole album · ${songCount}`
          : `${songs.length} of ${count(total, 'song')}`,
    unplayable,
  };
}
