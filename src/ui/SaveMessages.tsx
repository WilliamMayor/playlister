import { saveFailureWords } from '../mix/saveFailureWords.ts';
import { hashFor, type Route } from '../router.ts';
import { useStore, useStores } from '../stores.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';

/** What she must hear about a save, whichever screen she is on. */
export function SaveMessages({ screen }: { screen: Route['screen'] }) {
  const { mix } = useStores();
  const { interrupted, hasNews, failure, lastSave } = useStore(mix);
  const dismiss = (forget: () => void) => (
    <button
      className="btn"
      type="button"
      onClick={() => {
        forget();
        focusHeading();
      }}
    >
      Dismiss
    </button>
  );
  return (
    <>
      {interrupted !== undefined && (
        <Note
          title={`We can’t tell if “${interrupted}” was saved`}
          actions={dismiss(mix.dismissInterrupted)}
        >
          Playlister closed before it finished. Look for it in the Music app
          before you save again, or you could end up with two.
        </Note>
      )}
      {hasNews && failure && screen !== 'shuffle' && (
        <Note
          title={saveFailureWords(failure).title}
          actions={
            <>
              <a className="btn" href={hashFor({ screen: 'shuffle' })}>
                Go to your mix
              </a>
              {dismiss(mix.dismissNews)}
            </>
          }
        >
          {saveFailureWords(failure).body}
        </Note>
      )}
      {hasNews && !failure && lastSave && (
        <Note
          title={
            lastSave.simulated
              ? 'Nothing was saved to Apple Music'
              : `“${lastSave.name}” is saved`
          }
          isInformation
          actions={
            <>
              <a className="btn" href={hashFor({ screen: 'saved' })}>
                What to do next
              </a>
              {dismiss(mix.dismissNews)}
            </>
          }
        >
          {lastSave.simulated
            ? 'That’s the end of the demo.'
            : 'It’s on Apple Music, in the order you saw.'}
        </Note>
      )}
    </>
  );
}
