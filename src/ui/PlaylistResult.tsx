import type { UnavailableSong } from '../music/types.ts';
import { useStore, useStores } from '../stores.ts';
import { TryAgain } from './FailureNote.tsx';
import { belongsAtTop, playlistNotAddedReason } from './failureWords.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';
import { playlistAddedWords } from './playlistWords.ts';

/** What came of adding a playlist. AddFailures shows what belongs at the top. */
export function PlaylistResult() {
  const { picks } = useStores();
  const result = useStore(picks).playlistAdd;
  if (result?.state === 'failed' && !belongsAtTop(result.failure)) {
    const { playlist, failure } = result;
    return (
      <Note
        title={`“${playlist.name}” wasn’t added`}
        isInformation={failure.kind === 'rate-limited'}
        actions={
          <TryAgain
            onClick={() => {
              picks.addPlaylist(playlist);
              focusHeading();
            }}
          />
        }
      >
        {playlistNotAddedReason(failure)}
      </Note>
    );
  }
  if (result?.state !== 'added') return null;
  const { title, body } = playlistAddedWords(result);
  return (
    <>
      <Note title={title} isInformation>
        {body}
      </Note>
      {result.unavailable.length > 0 && (
        <UnavailableSongs songs={result.unavailable} />
      )}
    </>
  );
}

function UnavailableSongs({ songs }: { songs: readonly UnavailableSong[] }) {
  return (
    <ul aria-label="Songs that can’t be used">
      {songs.map(({ title, artist }, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they have no ID, and never change order.
        <li className="row" key={index}>
          <span className="row__text">
            <span className="name">{title || 'Untitled song'}</span>
            {artist && <span className="sub">{artist}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
