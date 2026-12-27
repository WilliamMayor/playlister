import { useEffect, useState, useSyncExternalStore } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import type { Song } from '../music/types.ts';
import { colourPicks } from '../picks/colours.ts';
import { createRandom } from '../shuffle/random.ts';
import { shuffleSongs } from '../shuffle/shuffle.ts';
import { useStores } from '../stores.ts';
import { failureFrom, failureWords } from '../ui/failureWords.ts';
import { focusHeading } from '../ui/focus.ts';
import { MixStrip } from '../ui/MixStrip.tsx';
import { Note } from '../ui/Note.tsx';
import { useVisit } from '../visit.ts';

export function WelcomeScreen() {
  const { service } = useStores();
  const { canSignIn, tryDemo } = useVisit();
  const signInState = useSyncExternalStore(
    service.onSignInStateChange,
    service.getSignInState,
  );
  const [failure, setFailure] = useState<MusicFailure>();
  // The message is above the button. An effect, because she may be in the demo
  // by the time a sign-in fails.
  useEffect(() => {
    if (failure) scrollTo(0, 0);
  }, [failure]);

  // Nothing may come before signIn(), or the browser may block Apple's window.
  // If it is blocked, this never settles, so the button must keep working.
  const signIn = () => {
    const attempt = service.signIn();
    setFailure(undefined);
    attempt.catch((error) => setFailure(failureFrom(error)));
  };

  return (
    <>
      {failure && (
        <SignInProblem
          failure={failure}
          onSignIn={() => {
            signIn();
            focusHeading(); // The button goes with the message.
          }}
        />
      )}
      <div className="hero">
        <div className="stack stack--5">
          <h1 tabIndex={-1}>Playlists that feel properly shuffled</h1>
          <p className="lead">
            Pick the albums and songs you love. Playlister mixes them so songs
            from the same album stay well apart, then saves the result as a new
            playlist on Apple Music.
          </p>
          <p className="only">
            <strong>For Apple Music subscribers only.</strong> You need a paid
            Apple Music subscription to save playlists. It doesn’t work with
            other music services.
          </p>
          <div className="btns">
            {canSignIn &&
              (signInState === 'checking' ? (
                <button
                  className="btn btn--primary"
                  type="button"
                  aria-disabled="true"
                >
                  Checking sign-in…
                </button>
              ) : (
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={signIn}
                >
                  Sign in to Apple Music
                </button>
              ))}
            <button
              className={`btn ${canSignIn ? '' : 'btn--primary'}`}
              type="button"
              onClick={tryDemo}
            >
              Try the demo
            </button>
          </div>
          <p className="small muted">
            {canSignIn
              ? 'Playlister reads your playlists so you can start from one, and adds the new ones you save. What you pick stays in this browser and is only sent to Apple. The demo needs no account and saves nothing.'
              : 'Signing in isn’t switched on for this site yet. The demo has real music to search and does everything except save.'}
          </p>
        </div>
        <Comparison />
      </div>
      <ol className="steps">
        <li>
          <h2>1. Pick</h2>
          <p className="muted">
            Search for albums and songs, or start from a playlist you already
            have.
          </p>
        </li>
        <li>
          <h2>2. Shuffle</h2>
          <p className="muted">
            See the new order. Not quite right? Shuffle again as often as you
            like.
          </p>
        </li>
        <li>
          <h2>3. Save and listen</h2>
          <p className="muted">
            Find it with your other playlists in the Music app, at home or in
            the car.
          </p>
        </li>
      </ol>
    </>
  );
}

interface SignInProblemProps {
  failure: MusicFailure;
  onSignIn: () => void;
}

function SignInProblem({ failure, onSignIn }: SignInProblemProps) {
  const { tryDemo } = useVisit();
  const { title, body, isInformation } = failureWords(failure);
  const button = (label: string, onClick: () => void) => (
    <button className="btn" type="button" onClick={onClick}>
      {label}
    </button>
  );
  switch (failure.kind) {
    case 'sign-in-cancelled':
      return (
        <Note title={title} isInformation={isInformation}>
          {body}
        </Note>
      );
    case 'no-subscription':
      return (
        <Note
          title={title}
          actions={
            <>
              {/* A refused sign-in has already been signed out. */}
              {button('Use a different account', onSignIn)}
              {button('Try the demo', tryDemo)}
            </>
          }
        >
          Playlister needs one to save playlists. If you subscribe with a
          different Apple account, sign in with that one.
        </Note>
      );
    default:
      return (
        <Note
          title={title}
          isInformation={isInformation}
          actions={button(
            failure.kind === 'signed-out'
              ? 'Sign in to Apple Music'
              : 'Try again',
            onSignIn,
          )}
        >
          {body}
        </Note>
      );
  }
}

const inOrder: Song[] = [8, 7, 6, 7].flatMap((length, album) =>
  Array.from({ length }, (_, index) => ({
    id: `${album}.${index}`,
    title: `Song ${album}.${index}`,
    artist: `Artist ${album}`,
    albumId: String(album),
    trackNumber: index + 1,
  })),
);
const { songs: hues } = colourPicks(inOrder);
/** A real mix, so that the claim beside it is true. */
const mixed = shuffleSongs(inOrder, createRandom(1)).songs;

function Comparison() {
  const strip = (songs: readonly Song[]) => (
    <MixStrip hues={songs.map(({ id }) => hues.get(id))} />
  );
  return (
    <div className="compare">
      <div>
        {strip(inOrder)}
        <p className="small muted">
          Four albums, one colour each, in album order
        </p>
      </div>
      <div>
        {strip(mixed)}
        <p className="small">
          <strong>The same songs, mixed by Playlister</strong>
        </p>
      </div>
    </div>
  );
}
