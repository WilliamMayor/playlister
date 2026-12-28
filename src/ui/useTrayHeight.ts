import { type RefObject, useLayoutEffect } from 'react';
import { revealFocused } from './focus.ts';

/**
 * Sets --tray-height, so that the page leaves room for whatever is fixed at the
 * bottom. Its messages change its height.
 */
export function useTrayHeight(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const tray = ref.current;
    const player = tray?.querySelector('.player');
    if (!tray || !player) return;
    const { style } = document.documentElement;
    let before = 0;
    const measure = () => {
      // In a short window, only the player is fixed.
      const isAlone = getComputedStyle(player).position === 'fixed';
      const fixed = isAlone ? player : tray;
      const { height } = fixed.getBoundingClientRect();
      if (height === before) return;
      style.setProperty('--tray-height', `${height}px`);
      if (height > before) revealFocused(fixed);
      before = height;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tray);
    observer.observe(player);
    return () => {
      observer.disconnect();
      style.removeProperty('--tray-height');
    };
  }, [ref]);
}
