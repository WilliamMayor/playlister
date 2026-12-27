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
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { PlaylistCover } from '../ui/covers.tsx';
import { FailureNote } from '../ui/FailureNote.tsx';
import { FindTabs } from '../ui/FindTabs.tsx';
import { belongsAtTop } from '../ui/failureWords.ts';
import { focusHeading } from '../ui/focus.ts';
import { PlaylistResult } from '../ui/PlaylistResult.tsx';
import { ReshuffleResult } from '../ui/ReshuffleResult.tsx';
import { RowSkeletons } from '../ui/Skeletons.tsx';
import { useLoad } from '../ui/useLoad.ts';
import { count } from '../ui/words.ts';

export function PlaylistsScreen() {
  const { service, picks, mix, reshuffle, announce } = useStores();
  const { playlistAdd } = useStore(picks);
  const reshuffling = useStore(reshuffle);
  const { isSaving, name: savingName } = useStore(mix);
  const savingId = useId();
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

  function begin(start: () => void) {
    flushSync(start);
    // The list may be long, so take her to where the progress is.
    panel.current?.querySelector('button')?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }

  const isWaiting =
    playlistAdd?.state === 'adding' || reshuffling?.state === 'loading';
  const note = failure && <FailureNote failure={failure} onRetry={retry} />;
  const isAtTop = failure && belongsAtTop(failure);
  return (
    <>
      {isAtTop && note}
      <h1 className="vh" tabIndex={-1}>
        Your playlists
      </h1>
      <FindTabs current="playlists" />
      <div className="text stack stack--2">
        <p>
          <strong>Reshuffle</strong> makes a new mix of just that playlist, in
          place of your picks. <strong>Add</strong> puts its songs with your
          picks.
        </p>
        <p>Saving always makes a new playlist. The original stays as it is.</p>
      </div>
      {playlistAdd?.state === 'adding' && (
        <LoadingPanel
          verb="Adding"
          loading={playlistAdd}
          onStop={picks.stopAddingPlaylist}
          panel={panel}
        />
      )}
      {reshuffling?.state === 'loading' && (
        <LoadingPanel
          verb="Reshuffling"
          loading={reshuffling}
          onStop={reshuffle.stop}
          panel={panel}
        />
      )}
      <PlaylistResult />
      <ReshuffleResult />
      {!isAtTop && note}
      {isLoading && (
        <div>
          <p className="muted">{status}</p>
          <RowSkeletons covers />
        </div>
      )}
      {playlists?.length === 0 && <NoPlaylists />}
      {playlists && playlists.length > 0 && isSaving && (
        <p id={savingId}>
          You can reshuffle once “{savingName.trim()}” has finished saving.
        </p>
      )}
      {playlists && playlists.length > 0 && (
        <ul>
          {playlists.map((playlist) => (
            <PlaylistRow
              playlist={playlist}
              isWaiting={isWaiting}
              savingId={isSaving ? savingId : undefined}
              onReshuffle={() => begin(() => reshuffle.start(playlist))}
              onAdd={() =>
                begin(() => {
                  reshuffle.dismiss();
                  picks.addPlaylist(playlist);
                })
              }
              key={playlist.id}
            />
          ))}
        </ul>
      )}
    </>
  );
}

interface LoadingPanelProps {
  verb: 'Adding' | 'Reshuffling';
  loading: { playlist: Playlist; loaded?: number; total?: number | undefined };
  onStop: () => void;
  panel: RefObject<HTMLElement | null>;
}

function LoadingPanel({ verb, loading, onStop, panel }: LoadingPanelProps) {
  const { playlist, loaded, total } = loading;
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
      <h2 id={headingId}>
        {verb} “{playlist.name}”
      </h2>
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
        aria-label={`Stop ${verb.toLowerCase()} ${playlist.name}`}
        onClick={onStop}
      >
        Stop
      </button>
    </section>
  );
}

interface PlaylistRowProps {
  playlist: Playlist;
  /** For a playlist already loading. */
  isWaiting: boolean;
  /** Set during a save. Names what says why she can't reshuffle yet. */
  savingId: string | undefined;
  onReshuffle: () => void;
  onAdd: () => void;
}

function PlaylistRow({
  playlist,
  isWaiting,
  savingId,
  onReshuffle,
  onAdd,
}: PlaylistRowProps) {
  const cannotReshuffle = isWaiting || savingId !== undefined;
  return (
    <li className="row row--playlist">
      <PlaylistCover playlist={playlist} />
      <span className="row__text">
        <span className="name">{playlist.name}</span>
      </span>
      <div className="btns">
        <button
          className="btn"
          type="button"
          aria-label={`Reshuffle ${playlist.name}`}
          aria-disabled={cannotReshuffle}
          aria-describedby={savingId}
          onClick={() => cannotReshuffle || onReshuffle()}
        >
          Reshuffle
        </button>
        <button
          className="btn"
          type="button"
          aria-label={`Add ${playlist.name}`}
          aria-disabled={isWaiting}
          onClick={() => isWaiting || onAdd()}
        >
          Add
        </button>
      </div>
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
