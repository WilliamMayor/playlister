import { ChevronDown } from 'lucide-react';
import { memo, useId, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  countLeftOut,
  describeChoice,
  leftOutGroups,
  leftOutHeading,
} from '../mix/leftOut.ts';
import type { LeaveOut, Mix } from '../mix/mix.ts';
import { useStore, useStores } from '../stores.ts';

const choices = [
  {
    key: 'live',
    label: 'Live recordings',
    hint: 'Only finds songs labelled live, in the song or album title.',
    nothing: 'None of these songs are labelled live.',
  },
  {
    key: 'covers',
    label: 'Covers',
    hint: 'Only finds songs labelled as a cover, karaoke or tribute. Most covers aren’t labelled, so they stay in.',
    nothing: 'None of these songs have one of those labels.',
  },
] as const;

/** Must stay on the page as the mix changes, so that focus isn't lost. */
export function LeaveOutChoices({ mix }: { mix: Mix }) {
  const { mix: store, announce } = useStores();
  const { leaveOut, isSaving } = useStore(store);
  const id = useId();
  const pressed = useRef<HTMLInputElement>(undefined);

  // What is above can grow or shrink, and move the box she pressed off screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new mix moves it.
  useLayoutEffect(() => {
    pressed.current?.scrollIntoView({ block: 'nearest' });
    pressed.current = undefined;
  }, [mix]);

  function choose(choice: keyof LeaveOut, box: HTMLInputElement) {
    if (isSaving) return;
    pressed.current = box;
    // Drawn first, because a message that appears with the new mix announces
    // itself, and would replace this.
    flushSync(() => store.setLeaveOut(choice, box.checked));
    const { mix: latest } = store.get();
    const words = latest && describeChoice(choice, mix, latest);
    if (words) announce(words);
  }

  return (
    <fieldset className="choices">
      <legend>Leave out</legend>
      {choices.map(({ key, label, hint, nothing }) => {
        const total = countLeftOut(mix, key);
        return (
          <div className="choice" key={key}>
            <input
              className="check"
              type="checkbox"
              id={`${id}${key}`}
              aria-describedby={`${id}${key}-hint`}
              aria-disabled={isSaving}
              checked={leaveOut[key]}
              onChange={({ target }) => choose(key, target)}
            />
            <label htmlFor={`${id}${key}`}>{label}</label>
            <p className="small muted" id={`${id}${key}-hint`}>
              {hint}
              {leaveOut[key] && (
                <>
                  {' '}
                  <strong>
                    {total > 0
                      ? `${total.toLocaleString('en-GB')} left out.`
                      : nothing}
                  </strong>
                </>
              )}
            </p>
          </div>
        );
      })}
    </fieldset>
  );
}

/** Not redrawn as she types a name: there can be hundreds of songs. */
export const LeftOutList = memo(function LeftOutList({ mix }: { mix: Mix }) {
  const id = useId();
  const groups = leftOutGroups(mix);
  if (groups.length === 0) return null;
  return (
    <details
      // On a wide window the closed heading follows her down the songs, but the
      // list opens above them.
      onToggle={({ currentTarget }) => {
        if (currentTarget.open)
          currentTarget.firstElementChild?.scrollIntoView({ block: 'nearest' });
      }}
    >
      <summary>
        {leftOutHeading(mix)}
        <ChevronDown className="icon" />
      </summary>
      <div className="stack small">
        {groups.map(({ key, name, lines }) => {
          const nameId = groups.length > 1 ? `${id}${key}` : undefined;
          return (
            <div className="stack stack--2" key={key}>
              {nameId && (
                <p id={nameId}>
                  <strong>{name}</strong>
                </p>
              )}
              <ul className="stack stack--2" aria-labelledby={nameId}>
                {lines.map(({ id: songId, text }) => (
                  <li key={songId}>{text}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </details>
  );
});
