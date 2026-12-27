const bars = [
  { x: 2, y: 9, height: 14, hue: 190 },
  { x: 8, y: 4, height: 20, hue: 70 },
  { x: 14, y: 11, height: 13, hue: 330 },
  { x: 20, y: 6, height: 17, hue: 190 },
];

/** Playlister's own logo. mark.svg is the same, for the browser tab. */
export function Mark() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      {bars.map(({ x, y, height, hue }) => (
        <rect
          key={x}
          x={x}
          y={y}
          width="4.5"
          height={height}
          rx="1.5"
          style={{ fill: `oklch(var(--album-l) var(--album-c) ${hue})` }}
        />
      ))}
    </svg>
  );
}
