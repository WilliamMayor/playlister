import { useCallback, useEffect } from 'react';
import type { Album, Artist } from '../music/types.ts';
import { useStores } from '../stores.ts';
import { AlbumGrid } from '../ui/AlbumGrid.tsx';
import { BackToSearch } from '../ui/BackToSearch.tsx';
import { FailureNote } from '../ui/FailureNote.tsx';
import { belongsAtTop } from '../ui/failureWords.ts';
import { AlbumSkeletons } from '../ui/Skeletons.tsx';
import { useLoad } from '../ui/useLoad.ts';
import { count } from '../ui/words.ts';

export function ArtistScreen({ artist }: { artist: Artist }) {
  const { service, loaded, announce } = useStores();
  const load = useCallback(
    async (signal: AbortSignal): Promise<readonly Album[]> => {
      const albums = await service.getArtistAlbums(artist.id, { signal });
      return albums.toSorted(
        (a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0),
      );
    },
    [service, artist.id],
  );
  const {
    data: albums,
    failure,
    retry,
  } = useLoad(load, loaded.artistAlbums, artist.id);

  const isLoading = !albums && !failure;
  const status = isLoading
    ? 'Loading albums…'
    : albums?.length === 0
      ? 'No albums found for this artist.'
      : albums?.length === 1
        ? '1 album'
        : albums && `${count(albums.length, 'album')}, newest first`;
  useEffect(() => {
    if (status) announce(status);
  }, [announce, status]);

  const note = failure && <FailureNote failure={failure} onRetry={retry} />;
  const isAtTop = failure && belongsAtTop(failure);
  return (
    <>
      {isAtTop && note}
      <BackToSearch label="Search" />
      <div className="stack">
        <h1 tabIndex={-1}>{artist.name}</h1>
        {status && <p className="muted">{status}</p>}
      </div>
      {!isAtTop && note}
      {isLoading && <AlbumSkeletons />}
      {albums && <AlbumGrid albums={albums} />}
    </>
  );
}
