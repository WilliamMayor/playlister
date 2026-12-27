import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { leftOutWords, tooFewWords } from '../mix/reshuffleWords.ts';
import type { UnavailableSong } from '../music/types.ts';
import { hashFor } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { FailureNote, TryAgain } from './FailureNote.tsx';
import { belongsAtTop, playlistNotAddedReason } from './failureWords.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';
import { UnavailableSongs } from './PlaylistResult.tsx';
import { count } from './words.ts';

/** Why a playlist wasn't reshuffled. ReshuffleAtTop shows the other reasons. */
export function ReshuffleResult() {
  const { reshuffle } = useStores();
  const result = useStore(reshuffle);
  if (!result) return null;
  const title = `“${result.playlist.name}” wasn’t reshuffled`;
  switch (result.state) {
    case 'stopped':
      if (result.hasLeft) return null;
      return (
        <Note title={title} isInformation>
          You stopped it before it finished. Your picks haven’t changed.
        </Note>
      );
    case 'failed':
      if (belongsAtTop(result.failure)) return null;
      return (
        <Note
          title={title}
          isInformation={result.failure.kind === 'rate-limited'}
          actions={
            <TryAgain
              onClick={() => {
                reshuffle.start(result.playlist);
                focusHeading();
              }}
            />
          }
        >
          {playlistNotAddedReason(result.failure)}
        </Note>
      );
    case 'too-few':
      return (
        <Note
          title={title}
          isInformation
          list={<ClosedList songs={result.unavailable} />}
        >
          {tooFewWords(result)}
        </Note>
      );
    default:
      return null;
  }
}

/** What isn't about Your playlists: her account, or that she left it. */
export function ReshuffleAtTop() {
  const { reshuffle } = useStores();
  const result = useStore(reshuffle);
  if (result?.state === 'failed' && belongsAtTop(result.failure)) {
    return (
      <FailureNote
        failure={result.failure}
        onRetry={() => reshuffle.start(result.playlist)}
      />
    );
  }
  if (result?.state !== 'stopped' || !result.hasLeft) return null;
  return (
    <Note
      title={`“${result.playlist.name}” wasn’t reshuffled`}
      isInformation
      actions={
        <a className="btn" href={hashFor({ screen: 'playlists' })}>
          Your playlists
        </a>
      }
    >
      It stopped when you left Your playlists. Your picks haven’t changed.
    </Note>
  );
}

/** Beside the new mix, says which of the playlist's songs aren't in it. */
export function ReshuffleLeftOut() {
  const result = useStore(useStores().reshuffle);
  const words = result?.state === 'done' && leftOutWords(result);
  if (!words) return null;
  return (
    <Note
      title={words.title}
      isInformation
      list={<ClosedList songs={result.unavailable} />}
    >
      {words.body}
    </Note>
  );
}

/** Closed to begin with, so that a long list doesn't push the rest away. */
function ClosedList({
  songs,
}: {
  songs: readonly UnavailableSong[];
}): ReactNode {
  if (songs.length === 0) return null;
  return (
    <details>
      <summary>
        Show the {songs.length === 1 ? 'song' : count(songs.length, 'song')}
        <ChevronDown className="icon" />
      </summary>
      <UnavailableSongs songs={songs} />
    </details>
  );
}
