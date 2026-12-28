import { useState } from 'react';
import type { MusicFailure } from '../music/errors.ts';
import type { PlayerMessage } from '../player/playerStore.ts';
import { playerWords } from '../player/playerWords.ts';
import { useStores } from '../stores.ts';
import { TryAgain } from './FailureNote.tsx';
import { failureWords } from './failureWords.ts';
import { Note } from './Note.tsx';
import { SignInButton } from './SignInButton.tsx';

export function PlayerNote({ message }: { message: PlayerMessage }) {
  const { player } = useStores();
  const [signInFailure, setSignInFailure] = useState<MusicFailure>();
  const failure =
    message.kind === 'failed' ? (signInFailure ?? message.failure) : undefined;
  const words =
    failure?.kind === 'sign-in-cancelled'
      ? failureWords(failure)
      : playerWords(failure ? { kind: 'failed', failure } : message);
  return (
    <Note
      title={words.title}
      isInformation={words.isInformation}
      onDismiss={player.dismiss}
      actions={failure && findAction(failure)}
    >
      {words.body}
    </Note>
  );

  function findAction({ kind }: MusicFailure) {
    switch (kind) {
      case 'unsupported-browser':
        return undefined;
      case 'signed-out':
      case 'sign-in-cancelled':
      case 'no-subscription':
        return (
          <SignInButton
            switchAccount={kind === 'no-subscription'}
            // Not started for her: browsers often block sound that starts
            // after a window closes.
            onSignedIn={player.dismiss}
            onFailure={setSignInFailure}
          />
        );
      default:
        return <TryAgain onClick={player.retry} />;
    }
  }
}
