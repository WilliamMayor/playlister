import type { Pick } from '../picks/picks.ts';

/** The date comes first because car screens cut long names short. */
export function suggestName(
  picked: readonly Pick[],
  used: readonly string[],
  today: Date,
): string {
  const date = today.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
  const source = picked[0]?.playlist;
  const isOnePlaylist =
    source && picked.every(({ playlist }) => playlist?.id === source.id);
  return unusedName(
    isOnePlaylist ? `${source.name} ${date}` : `${date} shuffle`,
    used,
  );
}

/** Adds a number, or raises the one it has, until it is unlike any other. */
export function unusedName(name: string, used: readonly string[]): string {
  const taken = new Set(used.map(simple));
  if (!taken.has(simple(name))) return name;
  const unnumbered = name.replace(/ \d+$/, '');
  // "Summer 2026" ends in a number of its own.
  const base = taken.has(simple(unnumbered)) ? unnumbered : name;
  let number = 2;
  while (taken.has(simple(`${base} ${number}`))) number++;
  return `${base} ${number}`;
}

const simple = (name: string) => name.trim().toLowerCase();
