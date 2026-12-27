import { type CSSProperties, type ReactNode, useState } from 'react';
import { numberFromId } from '../picks/colours.ts';

const shapes: ReactNode[] = [
  <>
    <circle cx="50" cy="50" r="30" />
    <circle cx="50" cy="50" r="12" className="cover__cut" />
  </>,
  <>
    <path d="M0 100L100 0V38L38 100z" />
    <path d="M62 100L100 62V100z" />
  </>,
  <>
    <circle cx="0" cy="100" r="78" />
    <circle cx="0" cy="100" r="42" className="cover__cut" />
  </>,
  <>
    <rect y="18" width="100" height="16" />
    <rect y="50" width="100" height="16" />
    <rect y="82" width="100" height="18" />
  </>,
  <>
    <circle cx="28" cy="34" r="20" />
    <circle cx="72" cy="66" r="20" />
  </>,
];

interface CoverProps {
  /** Chooses the shape. */
  id: string;
  /** Grey if missing, which means no known album. */
  hue: number | undefined;
  artworkUrl?: string | undefined;
  size?: 'lg' | 'fill';
}

/** The real cover if there is one, or else one of ours. Always decoration. */
export function Cover({ id, hue, artworkUrl, size }: CoverProps) {
  const [brokenUrl, setBrokenUrl] = useState<string>();
  const className = `cover ${size ? `cover--${size}` : ''}`;
  if (artworkUrl && artworkUrl !== brokenUrl) {
    return (
      <img
        className={className}
        src={artworkUrl}
        alt=""
        loading="lazy"
        onError={() => setBrokenUrl(artworkUrl)}
      />
    );
  }
  return (
    <svg
      className={`${className} cover--drawn ${hue === undefined ? 'cover--none' : ''}`}
      style={{ '--h': hue } as CSSProperties}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      {shapes[numberFromId(id) % shapes.length]}
    </svg>
  );
}
