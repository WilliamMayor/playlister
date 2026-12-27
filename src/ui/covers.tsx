import type { Album, Playlist, Song } from '../music/types.ts';
import { hueFromId } from '../picks/colours.ts';
import { playlistKey } from '../picks/picks.ts';
import { usePickColours } from '../picks/usePickColours.ts';
import { Cover } from './Cover.tsx';

/** Its colour among her picks, or one from its ID until it is picked. */
export function AlbumCover({
  album,
  size,
}: {
  album: Album;
  size: 'lg' | 'fill';
}) {
  const { albums } = usePickColours();
  return (
    <Cover
      id={album.id}
      hue={albums.get(album.id) ?? hueFromId(album.id)}
      artworkUrl={album.artworkUrl}
      size={size}
    />
  );
}

export function SongCover({ song }: { song: Song }) {
  const { songs, albums } = usePickColours();
  const albumKey = song.albumId ?? song.albumTitle;
  const hue =
    songs.get(song.id) ??
    albums.get(song.albumId ?? '') ??
    (albumKey ? hueFromId(albumKey) : undefined);
  return (
    <Cover id={albumKey ?? song.id} hue={hue} artworkUrl={song.artworkUrl} />
  );
}

/** Drawn the same here as for the playlist's row in her picks. */
export function PlaylistCover({ playlist }: { playlist: Playlist }) {
  const key = playlistKey(playlist);
  return (
    <Cover id={key} hue={hueFromId(key)} artworkUrl={playlist.artworkUrl} />
  );
}
