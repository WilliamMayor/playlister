/** "1 song", "1,234 songs". */
export function count(number: number, noun: string): string {
  return `${number.toLocaleString('en-GB')} ${noun}${number === 1 ? '' : 's'}`;
}

/** Rounds up, to go after "about". */
export function waitInWords(seconds: number): string {
  const rounded = Math.ceil(seconds / 5) * 5;
  return rounded < 60
    ? count(rounded, 'second')
    : count(Math.ceil(seconds / 60), 'minute');
}
