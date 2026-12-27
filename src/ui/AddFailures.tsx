import { useStore, useStores } from '../stores.ts';
import { FailureNote, TryAgain } from './FailureNote.tsx';
import { belongsAtTop, notAddedReason } from './failureWords.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';

/**
 * Albums that couldn't be added, when that can't be said beside the album: she
 * has moved on, or it concerns her account or the site.
 */
export function AddFailures() {
  const { picks } = useStores();
  const failures = [...useStore(picks).failures.values()];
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
    </>
  );
}
