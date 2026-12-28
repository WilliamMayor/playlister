import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Mix } from '../mix/mix.ts';
import {
  choiceWords,
  LOOKING,
  notFoundWords,
  searchWords,
} from '../mix/newSongsWords.ts';
import type { MusicFailure } from '../music/errors.ts';
import { useStore, useStores } from '../stores.ts';
import { TryAgain } from './FailureNote.tsx';
import { Note } from './Note.tsx';
import { SignInButton } from './SignInButton.tsx';

const PROBLEM_ID = 'new-songs-problem';

/** To the reason that new songs weren't added. */
export function goToProblem() {
  const heading = document.querySelector<HTMLElement>(`#${PROBLEM_ID} h2`);
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'center' });
}

/** Whether to mix in songs she didn't pick, and how finding them is going. */
export function AddNewSongs({ mix }: { mix: Mix }) {
  const { mix: store, player, announce } = useStores();
  const { wantsNew, newSongs, isSaving } = useStore(store);
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const words = wantsNew && searchWords(mix, newSongs);

  function choose(isOn: boolean) {
    if (isSaving) return;
    // Safari doesn't focus a box that is clicked.
    box.current?.focus();
    const { newSongs: before } = store.get();
    // Drawn first, as in LeaveOutChoices.
    flushSync(() => store.setWantsNew(isOn));
    const { mix: latest, newSongs: after } = store.get();
    const said =
      latest &&
      choiceWords(
        isOn,
        { mix, newSongs: before },
        { mix: latest, newSongs: after },
      );
    if (said) announce(player.tellStopped(said));
  }

  function lookAgain() {
    if (store.get().isSaving) return;
    flushSync(store.lookAgain);
    // The button has gone, along with its message.
    box.current?.focus();
    if (store.get().newSongs.state === 'looking') announce(LOOKING);
  }

  return (
    <div className="stack stack--2">
      <div className="choice">
        <input
          ref={box}
          className="check"
          type="checkbox"
          id={id}
          data-new-songs
          aria-describedby={`${id}-hint`}
          aria-disabled={isSaving}
          checked={wantsNew}
          onChange={({ target }) => choose(target.checked)}
        />
        <label htmlFor={id}>
          <strong>Add new songs</strong>
        </label>
        <p className="small muted" id={`${id}-hint`}>
          Mixes in songs by similar artists. Only good matches go in, so there
          may be just a few. Turn off any you don’t like.
          {words && (
            <>
              {' '}
              <strong>{words}</strong>
            </>
          )}
        </p>
      </div>
      {newSongs.state === 'failed' && (
        <div id={PROBLEM_ID}>
          <Problem failure={newSongs.failure} onRetry={lookAgain} />
        </div>
      )}
    </div>
  );
}

function Problem({
  failure,
  onRetry,
}: {
  failure: MusicFailure;
  /** Also called once she has signed in, if that was the trouble. */
  onRetry(): void;
}) {
  const [signInFailure, setSignInFailure] = useState<MusicFailure>();
  const shown = signInFailure ?? failure;
  const { body, isInformation } = notFoundWords(shown);
  const isWrongAccount = shown.kind === 'no-subscription';
  const needsSignIn =
    signInFailure || isWrongAccount || shown.kind === 'signed-out';
  return (
    <Note
      title="New songs weren’t added"
      isInformation={isInformation}
      actions={
        needsSignIn ? (
          <SignInButton
            switchAccount={isWrongAccount}
            onSignedIn={onRetry}
            onFailure={setSignInFailure}
          />
        ) : (
          <TryAgain onClick={onRetry} />
        )
      }
    >
      {body}
    </Note>
  );
}
