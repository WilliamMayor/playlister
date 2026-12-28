import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Put a control she has just used in the ref, and it stays on screen when
 * `change` next does: what is above it can grow or shrink, and push it off.
 */
export function useKeepInView(
  change: unknown,
): RefObject<HTMLElement | undefined> {
  const pressed = useRef<HTMLElement>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the change moves it.
  useLayoutEffect(() => {
    pressed.current?.scrollIntoView({ block: 'nearest' });
    pressed.current = undefined;
  }, [change]);
  return pressed;
}
