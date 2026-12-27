import { useState } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import { failureWords } from './failureWords.ts';
import { focusHeading } from './focus.ts';
import { Note } from './Note.tsx';
import { SignInButton } from './SignInButton.tsx';

interface FailureNoteProps {
  failure: MusicFailure;
  onRetry: () => void;
  /** Replaces the usual explanation. */
  body?: string | undefined;
}

export function FailureNote({ failure, onRetry, body }: FailureNoteProps) {
  const [signInFailure, setSignInFailure] = useState<MusicFailure>();
  const shown = signInFailure ?? failure;
  const words = failureWords(shown);

  const retry = () => {
    onRetry();
    focusHeading();
  };

  const isWrongAccount = shown.kind === 'no-subscription';
  const needsSignIn =
    isWrongAccount ||
    shown.kind === 'signed-out' ||
    shown.kind === 'sign-in-cancelled';
  const actions = needsSignIn ? (
    <SignInButton
      switchAccount={isWrongAccount}
      onSignedIn={retry}
      onFailure={setSignInFailure}
    />
  ) : (
    <TryAgain onClick={retry} />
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
