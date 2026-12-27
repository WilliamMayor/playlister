import { Check, Plus } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import type { Album, Song } from '../music/types.ts';
import { albumStatus, withAlbum } from '../picks/picks.ts';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { BackToSearch } from '../ui/BackToSearch.tsx';
import { AlbumCover } from '../ui/covers.tsx';
import { FailureNote } from '../ui/FailureNote.tsx';
import { belongsAtTop } from '../ui/failureWords.ts';
import { RowSkeletons } from '../ui/Skeletons.tsx';
import { SongRow } from '../ui/SongRow.tsx';
import { useLoad } from '../ui/useLoad.ts';
import { count } from '../ui/words.ts';

export function AlbumScreen({ album }: { album: Album }) {
  const { service, picks, loaded, announce } = useStores();
  const load = useCallback(
    async (signal: AbortSignal): Promise<readonly Song[]> => {
      const songs = await service.getAlbumSongs(album.id, { signal });
      if (songs.length > 0) picks.learnAlbum(album, songs);
      return withAlbum(album, songs);
    },
    [service, picks, album],
  );
  const {
    data: songs,
    failure,
    retry,
  } = useLoad(load, loaded.albumSongs, album.id);

  const isLoading = !songs && !failure;
  const playable = songs?.filter(({ unavailable }) => !unavailable);
  const status = isLoading
    ? 'Loading songs…'
    : playable?.length === 0
      ? 'This album has no songs Playlister can use.'
      : songs &&
        playable &&
        [album.releaseYear, songCount(songs.length, playable.length)]
          .filter(Boolean)
          .join(' · ');
  useEffect(() => {
    if (status) announce(status);
  }, [announce, status]);

  const note = failure && <FailureNote failure={failure} onRetry={retry} />;
  const isAtTop = failure && belongsAtTop(failure);
  return (
    <>
      {isAtTop && note}
      <BackToSearch label="Search" />
      <div className="head">
        <AlbumCover album={album} size="lg" />
        <div className="stack stack--2">
          <h1 tabIndex={-1}>{album.title}</h1>
          <ArtistName name={album.artist} />
          {status && <p className="muted">{status}</p>}
          {songs && playable && playable.length > 0 && (
            <div className="btns">
              <WholeAlbumButton album={album} songs={songs} />
            </div>
          )}
        </div>
      </div>
      {!isAtTop && note}
      {isLoading && <RowSkeletons />}
      {songs && <Discs songs={songs} />}
    </>
  );
}

function songCount(total: number, playable: number): string {
  const songs = count(total, 'song');
  const left = total - playable;
  if (left === 0) return songs;
  return `${songs}, ${left.toLocaleString('en-GB')} can’t be played`;
}

/** An album doesn't come with its artist's ID, so this searches instead. */
function ArtistName({ name }: { name: string }) {
  if (!name || name === 'Various Artists') return <p>{name}</p>;
  return (
    <p>
      <a href={hashFor({ screen: 'search', term: name })}>
        {name}
        <span className="vh">, search for this artist</span>
      </a>
    </p>
  );
}

interface WholeAlbumButtonProps {
  album: Album;
  songs: readonly Song[];
}

function WholeAlbumButton({ album, songs }: WholeAlbumButtonProps) {
  const { picks } = useStores();
  const { picked } = albumStatus(useStore(picks).picks, album);
  const playable = songs.filter(({ unavailable }) => !unavailable);
  const total = new Set(playable.map(({ id }) => id)).size;
  // "All" would be wrong if some can't be played.
  const isWhole = playable.length === songs.length && total > 1;
  const other = total - picked;
  // The status can go by Apple's track count, which includes unplayable songs.
  const isAll = picked >= total;
  const Icon = isAll ? Check : Plus;
  const label = isAll
    ? `${isWhole ? 'All ' : ''}${total} added. Remove`
    : picked === 0
      ? `Add ${isWhole ? 'all ' : ''}${count(total, 'song')}`
      : `Add the other ${other === 1 ? 'song' : count(other, 'song')}`;
  return (
    <button
      className={`btn ${isAll ? '' : 'btn--primary'}`}
      type="button"
      onClick={() =>
        isAll ? picks.removeAlbum(album) : picks.addAlbumSongs(album, songs)
      }
    >
      <Icon className="icon" /> {label}
    </button>
  );
}

function Discs({ songs }: { songs: readonly Song[] }) {
  const discOf = ({ discNumber = 1 }: Song) => discNumber;
  const discs = [...new Set(songs.map(discOf))];
  return discs.map((disc) => (
    <section key={disc}>
      {discs.length > 1 && <h2>Disc {disc}</h2>}
      <ol>
        {songs
          .filter((song) => discOf(song) === disc)
          .map((song) => (
            <SongRow song={song} detail={song.artist} key={song.id}>
              <span className="num">{song.trackNumber}</span>
            </SongRow>
          ))}
      </ol>
    </section>
  ));
}
