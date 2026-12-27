import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

export const sizes = {
  'a small phone': { width: 320, height: 568 },
  // A 1280px window at 200% zoom.
  '200% zoom': { width: 640, height: 400 },
  desktop: { width: 1280, height: 800 },
};

/** Fails if axe finds a fault, or anything runs off the side. */
export async function checkFaults(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Tabs until `target` has focus, checking nothing covers any stop. */
export async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 80; presses++) {
    await page.keyboard.press('Tab');
    const covered = await page.evaluate(() => {
      const focused = document.activeElement;
      if (!focused || focused === document.body) return 'nothing focused';
      const { left, top, width, height } = focused.getBoundingClientRect();
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      return hit && (focused.contains(hit) || hit.contains(focused))
        ? ''
        : focused.outerHTML.slice(0, 200);
    });
    expect(covered).toBe('');
    const isThere = await target.evaluate(
      (element) => element === document.activeElement,
    );
    if (isThere) return;
  }
  throw new Error('Never reached it by pressing Tab.');
}
