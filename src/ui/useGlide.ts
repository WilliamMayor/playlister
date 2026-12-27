import { type RefObject, useLayoutEffect, useRef } from 'react';

/** --duration-move and --ease-out in tokens.css. */
const DURATION_MS = 280;
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/**
 * Slides an element's children to their new places each time `order` changes.
 * They need keys, so that React moves them rather than redrawing them.
 */
export function useGlide(
  parent: RefObject<HTMLElement | null>,
  order: unknown,
) {
  const places = useRef(new Map<Element, { left: number; top: number }>());

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new order moves them.
  useLayoutEffect(() => {
    if (!parent.current) return;
    const { left, top } = parent.current.getBoundingClientRect();
    const before = places.current;
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Measured before anything moves, or each would make the browser start again.
    const children = [...parent.current.children].map((child) => {
      const box = child.getBoundingClientRect();
      const place = { left: box.left - left, top: box.top - top };
      return {
        child,
        place,
        isInView: box.bottom > 0 && box.top < innerHeight,
      };
    });
    places.current = new Map(
      children.map(({ child, place }) => [child, place]),
    );
    for (const { child, place, isInView } of children) {
      const old = before.get(child);
      if (!old || !isInView || isStill) continue;
      const from = `translate(${old.left - place.left}px, ${old.top - place.top}px)`;
      child.animate([{ transform: from }, { transform: 'none' }], {
        duration: DURATION_MS,
        easing: EASING,
      });
    }
  }, [parent, order]);
}
