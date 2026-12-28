import { useCallback, useLayoutEffect, useRef } from 'react';

/** How far down the page it is, however far she has scrolled. */
const findPlace = (element: HTMLElement) =>
  element.getBoundingClientRect().top + scrollY;

/**
 * Some browsers keep the page still themselves, which would move it twice. Set
 * on the body because near the end of the page Chrome ignores it on the root.
 */
function setAnchoring(value: 'none' | '') {
  document.body.style.overflowAnchor = value;
}

/**
 * Returns a function to call with a control just before it changes something.
 * Then, as `latest` and later `drawn` take that change in, whatever grows or
 * shrinks above the control doesn't move it on her screen. `message` is for
 * something else that can change the page by itself.
 */
export function useKeepPlace(
  latest: unknown,
  drawn: unknown,
  message?: unknown,
) {
  const held = useRef<{ element: HTMLElement; place: number }>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a message moves things too.
  useLayoutEffect(() => {
    if (!held.current) return;
    const { element, place } = held.current;
    const next = findPlace(element);
    if (next !== place) scrollBy({ top: next - place, behavior: 'instant' });
    held.current = { element, place: next };
    if (latest !== drawn) return;
    held.current = undefined;
    // Browsers do their part as they draw this, so not before then.
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (!held.current) setAnchoring('');
      }),
    );
  }, [latest, drawn, message]);
  return useCallback((element: HTMLElement) => {
    setAnchoring('none');
    held.current = { element, place: findPlace(element) };
  }, []);
}
