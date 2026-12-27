import type { Pick } from '../picks/picks.ts';

/** As `suggestName` writes it. */
const DATE =
  '(?:[1-9]|[12]\\d|3[01]) (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)';
/** As `unusedName` adds it. Stops at 19, because "3 May 26" ends in a year. */
const NUMBER = '(?: (?:[2-9]|1\\d))?';
const datedShuffle = new RegExp(`^${DATE} shuffle${NUMBER}$`);
const dateAtEnd = new RegExp(`(?<=\\S) ${DATE}${NUMBER}$`);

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
  if (!isOnePlaylist) return unusedName(`${date} shuffle`, used);
  // A name Playlister gave gets a new date in place of its old one. One she
  // ended in the same kind of date can't be told apart, and loses it too.
  const name = datedShuffle.test(source.name)
    ? `${date} shuffle`
    : `${source.name.replace(dateAtEnd, '')} ${date}`;
  // It may have been saved in another browser, so `used` may not have it.
  const taken = [...used, source.name];
  // "14 Jan shuffle 2" was numbered because "14 Jan shuffle" was taken.
  if (source.name.startsWith(`${name} `)) taken.push(name);
  return unusedName(name, taken);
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
