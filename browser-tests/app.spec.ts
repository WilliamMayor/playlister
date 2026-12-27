import { expect, test } from '@playwright/test';
import { mockApple } from './mockApple.ts';

// The base URL is a sub-path (see playwright.config.ts), so this also shows
// that the build finds its own files there.
test('the built app opens from a sub-path', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (response) => {
    if (!response.ok()) problems.push(`${response.status()} ${response.url()}`);
  });

  await mockApple(page);
  await page.goto('./');

  await expect(
    page.getByRole('button', { name: 'Sign in to Apple Music' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/playlister\/$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Playlists that feel' }),
  ).toBeVisible();
  await expect(
    page.getByText('website for Apple Music subscribers'),
  ).toBeVisible();
  expect(problems).toEqual([]);
});
