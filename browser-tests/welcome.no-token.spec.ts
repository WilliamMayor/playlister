import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import { mockItunes } from './mockItunes.ts';

// This build has no Apple token.

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const demoBar = (page: Page) => page.getByRole('region', { name: 'Demo' });

test.beforeEach(async ({ page }) => {
  await mockItunes(page);
});

test('says what the app does and who it is for, and offers only the demo', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Welcome – Playlister');
  await expect(page.getByText('Playlister mixes them')).toBeVisible();
  await expect(
    page.getByText('For Apple Music subscribers only.'),
  ).toBeVisible();
  await expect(
    page.getByText('Signing in isn’t switched on for this site yet.'),
  ).toBeVisible();
  await expect(page.getByText('not affiliated with')).toBeVisible();
  await expect(page.getByRole('button', { name: /sign/i })).toHaveCount(0);
  await expect(demoBar(page)).toHaveCount(0);
});

test('the demo works, survives a reload, and keeps its picks after leaving', async ({
  page,
}) => {
  await page.goto('./');
  await button(page, 'Try the demo').click();
  await expect(page).toHaveTitle('Find music – Playlister');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(demoBar(page)).toContainText('Nothing is saved to Apple Music.');
  await expect(button(page, 'Sign out')).toHaveCount(0);

  await page.getByRole('searchbox').fill('lanterns');
  await button(page, 'Add all 6 songs on Night Bus').click();
  await expect(page.getByText('Whole album · 6 songs')).toBeVisible();
  await page.reload();
  await expect(demoBar(page)).toBeVisible();
  await expect(page.getByText('Whole album · 6 songs')).toBeVisible();

  await button(page, 'Leave demo').click();
  await expect(page).toHaveURL(/#welcome$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(demoBar(page)).toHaveCount(0);
  await page.reload();
  await expect(page).toHaveTitle('Welcome – Playlister');
  await page.goBack();
  await expect(page).toHaveTitle('Welcome – Playlister');

  await button(page, 'Try the demo').click();
  await expect(page.getByText('Whole album · 6 songs')).toBeVisible();
});

for (const [name, viewport] of Object.entries(sizes)) {
  test(`in and out by keyboard, on ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./');
    await tabTo(page, button(page, 'Try the demo'));
    await page.keyboard.press('Enter');
    await expect(demoBar(page)).toBeVisible();
    await page.reload();
    await tabTo(page, button(page, 'Leave demo'));
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle('Welcome – Playlister');
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('./');
      await expect(button(page, 'Try the demo')).toBeVisible();
      await checkAccessibility(page);
    });
  }
}
