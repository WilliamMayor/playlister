import { expect, type Page } from '@playwright/test';

/** Unfolds "How to shuffle" and "Leave out", unless they are already. */
export async function openOptions(page: Page) {
  const options = page.locator('details.options');
  await expect(options).toHaveCount(1);
  if (!(await options.evaluate((element) => element.hasAttribute('open')))) {
    await options.locator('summary').click();
  }
  await expect(options).toHaveAttribute('open');
}
