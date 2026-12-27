import type { Page } from '@playwright/test';

/** Skips Welcome, as for someone who was in the demo before a reload. */
export async function startInDemo(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('playlister:in-demo', 'true'),
  );
}
