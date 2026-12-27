import { useStore, useStores } from '../stores.ts';
import { FailureNote, TryAgain } from './FailureNote.tsx';
import { belongsAtTop, notAddedReason } from './failureWords.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';
import { PlaylistResult } from './PlaylistResult.tsx';

/**
 * What came of adding music, when that can't be said where she added it: she
 * has moved on, or it concerns her account or the site.
 */
export function AddFailures() {
  const { picks, router } = useStores();
  const isOnPlaylists = useStore(router).screen === 'playlists';
  const { failures: byAlbum, playlistAdd } = useStore(picks);
  const failures = [...byAlbum.values()];
  const away = failures.filter((failure) => failure.away);
  const general = failures.find(({ reason }) => belongsAtTop(reason));
  return (
    <>
      {general && general.reason.kind !== 'no-songs' && (
        <FailureNote
          failure={general.reason}
          onRetry={() => picks.addAlbum(general.album)}
        />
      )}
      {away.map(({ album, reason }) => (
        <Note
          key={album.id}
          title={`“${album.title}” wasn’t added`}
          isInformation={reason.kind === 'rate-limited'}
          actions={
            <TryAgain
              onClick={() => {
                picks.addAlbum(album);
                focusHeading();
              }}
            />
          }
        >
          {notAddedReason(reason)}
        </Note>
      ))}
      {playlistAdd?.state === 'failed' && belongsAtTop(playlistAdd.failure) ? (
        <FailureNote
          failure={playlistAdd.failure}
          onRetry={() => picks.addPlaylist(playlistAdd.playlist)}
        />
      ) : (
        !isOnPlaylists && <PlaylistResult />
      )}
    </>
  );
}
