import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { Playlist } from '../music/types.ts';
import type { PlaylistAdd } from '../picks/picksStore.ts';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { PlaylistCover } from '../ui/covers.tsx';
import { FailureNote } from '../ui/FailureNote.tsx';
import { FindTabs } from '../ui/FindTabs.tsx';
import { belongsAtTop } from '../ui/failureWords.ts';
import { focusHeading } from '../ui/focus.ts';
import { PlaylistResult } from '../ui/PlaylistResult.tsx';
import { RowSkeletons } from '../ui/Skeletons.tsx';
import { useLoad } from '../ui/useLoad.ts';
import { count } from '../ui/words.ts';

export function PlaylistsScreen() {
  const { service, picks, announce } = useStores();
  const { playlistAdd } = useStore(picks);
  const panel = useRef<HTMLElement>(null);
  const load = useCallback(
    (signal: AbortSignal): Promise<readonly Playlist[]> =>
      service.getLibraryPlaylists({ signal }),
    [service],
  );
  // Only remembered while on screen: her playlists change, such as after a save.
  const [known] = useState(() => new Map<string, readonly Playlist[]>());
  const { data: playlists, failure, retry } = useLoad(load, known, 'playlists');

  const isLoading = !playlists && !failure;
  const status = isLoading
    ? 'Loading playlists…'
    : playlists?.length === 0
      ? 'No playlists yet'
      : playlists && count(playlists.length, 'playlist');
  useEffect(() => {
    if (status) announce(status);
  }, [announce, status]);

  function add(playlist: Playlist) {
    flushSync(() => picks.addPlaylist(playlist));
    // The list may be long, so take her to where the progress is.
    panel.current?.querySelector('button')?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }

  const note = failure && <FailureNote failure={failure} onRetry={retry} />;
  const isAtTop = failure && belongsAtTop(failure);
  return (
    <>
      {isAtTop && note}
      <h1 className="vh" tabIndex={-1}>
        Your playlists
      </h1>
      <FindTabs current="playlists" />
      <p className="text">
        Add a playlist’s songs to your picks, then shuffle them properly. The
        original playlist won’t change.
      </p>
      {playlistAdd?.state === 'adding' && (
        <AddingPanel adding={playlistAdd} panel={panel} />
      )}
      <PlaylistResult />
      {!isAtTop && note}
      {isLoading && (
        <div>
          <p className="muted">{status}</p>
          <RowSkeletons covers />
        </div>
      )}
      {playlists?.length === 0 && <NoPlaylists />}
      {playlists && playlists.length > 0 && (
        <ul>
          {playlists.map((playlist) => (
            <PlaylistRow
              playlist={playlist}
              isWaiting={playlistAdd?.state === 'adding'}
              onAdd={() => add(playlist)}
              key={playlist.id}
            />
          ))}
        </ul>
      )}
    </>
  );
}

interface AddingPanelProps {
  adding: Extract<PlaylistAdd, { state: 'adding' }>;
  panel: RefObject<HTMLElement | null>;
}

function AddingPanel({ adding, panel }: AddingPanelProps) {
  const { picks } = useStores();
  const { playlist, loaded, total } = adding;
  const headingId = useId();
  const progressId = useId();

  // Its Stop button goes when the songs arrive, and may have focus.
  useLayoutEffect(() => {
    const element = panel.current;
    return () => {
      if (element?.contains(document.activeElement)) focusHeading();
    };
  }, [panel]);

  return (
    <section className="panel stack" aria-labelledby={headingId} ref={panel}>
      <h2 id={headingId}>Adding “{playlist.name}”</h2>
      {loaded !== undefined && total ? (
        <>
          <label htmlFor={progressId}>
            {loaded.toLocaleString('en-GB')} of {count(total, 'song')}
          </label>
          <progress id={progressId} max={total} value={loaded} />
        </>
      ) : (
        <p>
          {loaded === undefined
            ? 'Loading songs…'
            : `${count(loaded, 'song')} so far`}
        </p>
      )}
      <button
        className="btn"
        type="button"
        aria-label={`Stop adding ${playlist.name}`}
        onClick={picks.stopAddingPlaylist}
      >
        Stop
      </button>
    </section>
  );
}

interface PlaylistRowProps {
  playlist: Playlist;
  /** For a playlist already being added. */
  isWaiting: boolean;
  onAdd: () => void;
}

function PlaylistRow({ playlist, isWaiting, onAdd }: PlaylistRowProps) {
  return (
    <li className="row">
      <PlaylistCover playlist={playlist} />
      <span className="row__text">
        <span className="name">{playlist.name}</span>
      </span>
      <button
        className="btn"
        type="button"
        aria-label={`Add ${playlist.name}`}
        aria-disabled={isWaiting}
        onClick={() => isWaiting || onAdd()}
      >
        Add
      </button>
    </li>
  );
}

function NoPlaylists() {
  return (
    <div className="empty stack text">
      <h2>No playlists yet</h2>
      <p className="muted">
        Playlists you make in the Music app show up here. For now, search for
        some music to get going.
      </p>
      <a
        className="btn btn--primary"
        href={hashFor({ screen: 'search', term: '' })}
      >
        Search for music
      </a>
    </div>
  );
}
