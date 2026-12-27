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
}

/** An album whose songs have been fetched, so its true size is known. */
export interface KnownAlbum {
  title: string;
  songIds: readonly string[];
}

export interface Picks {
  /** In the order added. No song ID appears twice. */
  items: readonly Pick[];
  /** By album ID. */
  albums: ReadonlyMap<string, KnownAlbum>;
}

export const noPicks: Picks = { items: [], albums: new Map() };

/** Songs already picked stay where they are. */
export function addSongs(
  picks: Picks,
  songs: readonly Song[],
  playlist?: PickedPlaylist,
): Picks {
  const picked = pickedIds(picks);
  const added: Pick[] = [];
  for (const song of songs) {
    if (picked.has(song.id)) continue;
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
  const known = {
    title: album.title,
    songIds: [...new Set(songs.map(({ id }) => id))],
  };
  return { ...picks, albums: new Map(picks.albums).set(album.id, known) };
}

export interface AlbumStatus {
  state: 'none' | 'some' | 'all';
  picked: number;
  total: number | undefined;
}

export function albumStatus(picks: Picks, album: Album): AlbumStatus {
  const picked = pickedSongsOnAlbum(picks, album.id).length;
  const total = picks.albums.get(album.id)?.songIds.length ?? album.trackCount;
  if (picked === 0) return { state: 'none', picked, total };
  const all = total !== undefined && picked >= total;
  return { state: all ? 'all' : 'some', picked, total };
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
    return { name: playlist.name, detail: `Playlist · ${songCount}` };
  }
  if (songs.length === 1) {
    return { name: song.title, detail: `${songCount} · ${song.artist}` };
  }
  const known = picks.albums.get(song.albumId ?? '');
  const total = known?.songIds.length;
  return {
    name: known?.title ?? song.albumTitle ?? song.title,
    detail:
      total === undefined
        ? songCount
        : songs.length >= total
          ? `Whole album · ${songCount}`
          : `${songs.length} of ${count(total, 'song')}`,
  };
}
