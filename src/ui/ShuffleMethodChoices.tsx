import { useId } from 'react';
import { flushSync } from 'react-dom';
import { shuffledAgain } from '../mix/leftOut.ts';
import type { Mix } from '../mix/mix.ts';
import type { ShuffleMethod } from '../shuffle/shuffle.ts';
import { useStore, useStores } from '../stores.ts';
import { useKeepInView } from './useKeepInView.ts';

const methods: readonly {
  key: ShuffleMethod;
  label: string;
  hint: string;
}[] = [
  {
    key: 'spread',
    label: 'Spread out',
    hint: 'Keeps songs from the same album or artist apart where it can.',
  },
  {
    key: 'random',
    label: 'Completely random',
    hint: 'Pure chance. Songs from the same album or artist can play in a row.',
  },
];

export function ShuffleMethodChoices({ mix }: { mix: Mix }) {
  const { mix: store, player, announce } = useStores();
  const { method, isSaving } = useStore(store);
  const id = useId();
  const pressed = useKeepInView(mix);

  function choose(choice: ShuffleMethod, button: HTMLInputElement) {
    if (isSaving) return;
    pressed.current = button;
    // Drawn first, as in LeaveOutChoices.
    flushSync(() => store.setMethod(choice));
    const { mix: latest } = store.get();
    if (latest) announce(player.tellStopped(shuffledAgain(latest)));
  }

  return (
    <fieldset className="choices">
      <legend>How to shuffle</legend>
      {methods.map(({ key, label, hint }) => (
        <div className="choice" key={key}>
          <input
            className="check"
            type="radio"
            name={id}
            id={`${id}${key}`}
            aria-describedby={`${id}${key}-hint`}
            aria-disabled={isSaving}
            checked={method === key}
            onChange={({ target }) => choose(key, target)}
          />
          <label htmlFor={`${id}${key}`}>{label}</label>
          <p className="small muted" id={`${id}${key}-hint`}>
            {hint}
          </p>
        </div>
      ))}
    </fieldset>
  );
}
