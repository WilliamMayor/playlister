import { Check, Plus, X } from 'lucide-react';
import { useEffect } from 'react';
import type { Album } from '../music/types.ts';
import { type AlbumStatus, albumStatus } from '../picks/picks.ts';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { AlbumCover } from './covers.tsx';
import { notAddedReason } from './failureWords.ts';
import { count, unplayableWords } from './words.ts';

export function AlbumGrid({ albums }: { albums: readonly Album[] }) {
  return (
    <ul className="albums">
      {albums.map((album) => (
        <AlbumCard album={album} key={album.id} />
      ))}
    </ul>
  );
}

function AlbumCard({ album }: { album: Album }) {
  const { picks, opened } = useStores();
  const state = useStore(picks);
  const status = albumStatus(state.picks, album);
  const failure = state.failures.get(album.id);
  const href = hashFor({ screen: 'album', id: album.id });
  const open = () => opened.albums.set(album.id, album);

  // Lets a failure be shown here, or at the top if she has moved on.
  useEffect(() => picks.showAlbum(album.id), [picks, album.id]);

  return (
    <li className="album">
      {/* biome-ignore lint/a11y/useAnchorContent: the same link as the title, for pressing the cover. */}
      <a href={href} onClick={open} aria-hidden="true" tabIndex={-1}>
        <AlbumCover album={album} size="fill" />
      </a>
      <div className="album__foot">
        <div>
          <a className="name" href={href} onClick={open}>
            {album.title}
          </a>
          <span className="sub">{album.artist}</span>
          {failure && !failure.away ? (
            <span className="sub err">
              Not added. {notAddedReason(failure.reason)}
            </span>
          ) : (
            status.state === 'some' && (
              <span className="sub">
                {status.total === undefined
                  ? `${status.picked} added`
                  : `${status.picked} of ${status.total} added`}
              </span>
            )
          )}
          {status.state === 'all' && status.unplayable && (
            <span className="sub">{unplayableWords(status.unplayable)}</span>
          )}
        </div>
        <AlbumButton
          album={album}
          status={status}
          isWaiting={state.adding.has(album.id)}
        />
      </div>
    </li>
  );
}

interface AlbumButtonProps {
  album: Album;
  status: AlbumStatus;
  isWaiting: boolean;
}

/** Always the same button, so that it keeps focus as its job changes. */
function AlbumButton({ album, status, isWaiting }: AlbumButtonProps) {
  const { picks } = useStores();
  const { label, Icon, look, onClick } = describe();
  return (
    <button
      className={`add ${look}`}
      type="button"
      aria-label={label}
      onClick={onClick}
    >
      <Icon className="icon" />
    </button>
  );

  function describe() {
    const { title } = album;
    if (isWaiting) {
      return {
        label: `Stop adding ${title}`,
        Icon: X,
        look: 'add--wait',
        onClick: () => picks.stopAdding(album.id),
      };
    }
    if (status.state === 'all') {
      return {
        label: `Remove ${allSongs(status)} on ${title}`,
        Icon: Check,
        look: 'add--on',
        onClick: () => picks.removeAlbum(album),
      };
    }
    return {
      label:
        status.state === 'some'
          ? `Add the rest of ${title}`
          : `Add ${allSongs(status)} on ${title}`,
      Icon: Plus,
      look: '',
      onClick: () => picks.addAlbum(album),
    };
  }
}

function allSongs({ total, unplayable }: AlbumStatus): string {
  // None of its songs may be playable.
  if (!total) return 'all songs';
  // "All" would be wrong.
  if (unplayable) return count(total, 'song');
  return total === 1 ? 'the song' : `all ${count(total, 'song')}`;
}
