import { useState } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import { useStores } from '../stores.ts';
import {
  type FailureWords,
  failureFrom,
  failureWords,
} from './failureWords.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';

interface FailureNoteProps {
  failure: MusicFailure;
  /** Also called once she has signed in, if that was the trouble. */
  onRetry: () => void;
  /** Replaces the usual explanation. */
  body?: string | undefined;
  /**
   * For a failed save: what to say, without a Try again button. The app never
   * saves again by itself, as that could make a second playlist.
   */
  saveWords?: FailureWords;
}

export function FailureNote({
  failure,
  onRetry,
  body,
  saveWords,
}: FailureNoteProps) {
  const { service } = useStores();
  const [signInFailure, setSignInFailure] = useState<MusicFailure>();
  const shown = signInFailure ?? failure;
  const words = (!signInFailure && saveWords) || failureWords(shown);

  const retry = () => {
    onRetry();
    focusHeading();
  };
  const signIn = () => {
    service
      .signIn()
      .then(retry, (error) => setSignInFailure(failureFrom(error)));
  };

  // "Use a different account" needs signing out first, which is #jpt's.
  const needsSignIn =
    shown.kind === 'signed-out' ||
    shown.kind === 'sign-in-cancelled' ||
    (saveWords && signInFailure);
  const actions = needsSignIn ? (
    <button className="btn btn--primary" type="button" onClick={signIn}>
      Sign in to Apple Music
    </button>
  ) : (
    shown.kind !== 'no-subscription' &&
    !saveWords && <TryAgain onClick={retry} />
  );
  return (
    <Note
      title={words.title}
      isInformation={words.isInformation}
      actions={actions}
    >
      {(!signInFailure && body) || words.body}
    </Note>
  );
}

export function TryAgain({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn" type="button" onClick={onClick}>
      Try again
    </button>
  );
}
