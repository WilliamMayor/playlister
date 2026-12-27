/** "1 song", "1,234 songs". */
export function count(number: number, noun: string): string {
  return `${number.toLocaleString('en-GB')} ${noun}${number === 1 ? '' : 's'}`;
}

/** Names every one of them, so that she knows what was left out. */
export function unplayableWords(titles: readonly string[]): string {
  const names = titles.map((title) => `“${title || 'Untitled song'}”`);
  const last = names.at(-1);
  if (names.length <= 1) return `${last} can’t be played.`;
  const list = `${names.slice(0, -1).join(', ')} and ${last}`;
  return `${count(names.length, 'song')} can’t be played: ${list}.`;
}

/** Rounds up, to go after "about". */
export function waitInWords(seconds: number): string {
  const rounded = Math.ceil(seconds / 5) * 5;
  return rounded < 60
    ? count(rounded, 'second')
    : count(Math.ceil(seconds / 60), 'minute');
}
