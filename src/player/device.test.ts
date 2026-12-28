import { expect, it } from 'vitest';
import { isAppleMobile } from './device.ts';

const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15';

it.each([
  [
    'an iPhone',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)',
    5,
    true,
  ],
  ['an iPad', 'Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X)', 5, true],
  ['an iPad that says it is a Mac', mac, 5, true],
  ['a Mac', mac, 0, false],
  [
    'a Windows computer with a touch screen',
    'Mozilla/5.0 (Windows NT 10.0)',
    10,
    false,
  ],
  ['an Android phone', 'Mozilla/5.0 (Linux; Android 16)', 5, false],
])('recognises %s', (_, userAgent, maxTouchPoints, expected) => {
  expect(isAppleMobile({ userAgent, maxTouchPoints })).toBe(expected);
});
