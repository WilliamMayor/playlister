import type { CSSProperties } from 'react';

const MANY = 60;

/** One bar per song. Decoration: always put words beside it that say the same. */
export function MixStrip({ hues }: { hues: readonly (number | undefined)[] }) {
  return (
    <div
      className={`strip ${hues.length > MANY ? 'strip--many' : ''}`}
      aria-hidden="true"
    >
      {hues.map((hue, index) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: bars are alike.
          key={index}
          className={hue === undefined ? 'strip__none' : undefined}
          style={{ '--h': hue } as CSSProperties}
        />
      ))}
    </div>
  );
}
