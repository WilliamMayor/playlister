import { expect, test } from '@playwright/test';
import { checkAccessibility, sizes } from './accessibility.ts';

// This build has no Apple token, so nobody can sign in.

test('says what the app does, and that signing in isn’t switched on', async ({
  page,
}) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    const { hostname } = new URL(request.url());
    if (hostname !== 'localhost') problems.push(request.url());
  });
  // As an earlier version left it, which had a demo.
  await page.addInitScript(() => {
    if (location.protocol === 'about:') return; // It has no storage.
    localStorage.setItem('playlister:in-demo', 'true');
  });
  for (const hash of ['', '#playlists', '#shuffle']) {
    await page.goto('about:blank');
    await page.goto(`./${hash}`);
    await expect(page).toHaveTitle('Welcome – Playlister');
    await expect(page.getByText('Playlister mixes them')).toBeVisible();
    await expect(
      page.getByText('For Apple Music subscribers only.'),
    ).toBeVisible();
    await expect(
      page.getByText('Signing in isn’t switched on for this site yet.'),
    ).toBeVisible();
    await expect(page.getByText('not affiliated with')).toBeVisible();
    // Only "Skip to content", which works.
    await expect(page.getByRole('button')).toHaveText(['Skip to content']);
  }
  expect(problems).toEqual([]);
});

for (const [name, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('./');
      await expect(page.getByText('isn’t switched on')).toBeVisible();
      await checkAccessibility(page);
    });
  }
}
