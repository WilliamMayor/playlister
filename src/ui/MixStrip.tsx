import type { CSSProperties, Ref } from 'react';

const MANY = 60;

interface MixStripProps {
  /** Undefined for a song with no known album. */
  hues: readonly (number | undefined)[];
  /** Which bars are new songs. They are half as tall, and have no hue. */
  areNew?: readonly boolean[];
  /** One for each bar, so that a bar can be followed when the order changes. */
  keys?: readonly string[];
  ref?: Ref<HTMLDivElement>;
}

/** One bar per song. Decoration: always put words beside it that say the same. */
export function MixStrip({ hues, areNew, keys, ref }: MixStripProps) {
  return (
    <div
      ref={ref}
      className={`strip ${hues.length > MANY ? 'strip--many' : ''}`}
      aria-hidden="true"
    >
      {hues.map((hue, index) => (
        <i
          key={keys?.[index] ?? index}
          className={
            areNew?.[index]
              ? 'strip__new'
              : hue === undefined
                ? 'strip__none'
                : undefined
          }
          style={{ '--h': hue } as CSSProperties}
        />
      ))}
    </div>
  );
}
