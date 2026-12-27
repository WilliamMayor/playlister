import { useState } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import { useStores } from '../stores.ts';
import { failureFrom } from './failureWords.ts';

interface SignInButtonProps {
  onSignedIn: () => void;
  onFailure: (failure: MusicFailure) => void;
  /** This account can't be used, so sign out of it first. */
  switchAccount?: boolean;
}

/**
 * Signs in straight from the press, because browsers may block a window that
 * opens after a wait. So changing account takes two presses while she is signed
 * in: one to sign out, then one to sign in.
 */
export function SignInButton({
  onSignedIn,
  onFailure,
  switchAccount = false,
}: SignInButtonProps) {
  const { service, announce } = useStores();
  const [hasSignedOut, setHasSignedOut] = useState(false);
  const isSwitch = switchAccount && !hasSignedOut;
  const fail = (error: unknown) => onFailure(failureFrom(error));

  const press = () => {
    if (isSwitch && service.getSignInState() === 'signed-in') {
      service.signOut().then(() => {
        setHasSignedOut(true);
        announce('Signed out. Now sign in with a different account.');
      }, fail);
    } else {
      service.signIn().then(onSignedIn, fail);
    }
  };
  return (
    <button
      className={`btn ${isSwitch ? '' : 'btn--primary'}`}
      type="button"
      onClick={press}
    >
      {isSwitch ? 'Use a different account' : 'Sign in to Apple Music'}
    </button>
  );
}
