import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import { type MockApple, mockApple, startSignedIn } from './mockApple.ts';

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Your picks' });
/** What screen readers were last told, apart from the Undo message. */
const announcement = (page: Page) => page.locator('p[role=status]');

test.describe('adding a playlist', () => {
  let apple: MockApple;
  test.beforeEach(async ({ page }) => {
    apple = await mockApple(page);
    await startSignedIn(page);
    await page.goto('./');
    await page
      .getByRole('link', { name: 'Your playlists', exact: true })
      .click();
    // Tests that make every request fail would otherwise catch the list's too.
    await expect(button(page, 'Add Quiet Sunday')).toBeVisible();
  });

  test('adding a playlist, then the same one again', async ({ page }) => {
    await expect(page).toHaveTitle('Your playlists – Playlister');
    await expect(page.getByText('The original stays as it is.')).toBeVisible();
    await button(page, 'Add Quiet Sunday').click();

    await expect(
      heading(page, 'Added 7 songs from “Quiet Sunday”'),
    ).toBeVisible();
    const unusable = page.getByRole('list', {
      name: 'Songs that can’t be used',
    });
    await expect(unusable.getByRole('listitem')).toHaveText([
      'Rainy WindowThe Made-Up Band',
    ]);
    await expect(panel(page).getByText('Playlist · 7 songs')).toBeVisible();
    await expect(announcement(page)).toHaveText(
      'Added 7 songs from “Quiet Sunday”. 1 can’t be used. It may be a video, or a song that isn’t on Apple Music:',
    );

    await button(page, 'Add Quiet Sunday').click();
    await expect(
      heading(page, 'Nothing new to add from “Quiet Sunday”'),
    ).toBeVisible();
    await expect(
      page.getByRole('main').getByText('7 were already in your picks.'),
    ).toBeVisible();
    await expect(
      panel(page).getByText('7 songs', { exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(panel(page).getByText('Playlist · 7 songs')).toBeVisible();
  });

  test('undoing it', async ({ page }) => {
    await button(page, 'Add Quiet Sunday').click();
    await button(page, 'Undo').click();
    await expect(panel(page).getByText('Nothing picked yet.')).toBeVisible();
    await expect(
      heading(page, 'Added 7 songs from “Quiet Sunday”'),
    ).toBeHidden();
  });

  test('offline, then trying again', async ({ page }) => {
    apple.override = () => 'offline';
    await button(page, 'Add Quiet Sunday').click();
    await expect(page.getByRole('alert')).toContainText(
      '“Quiet Sunday” wasn’t added',
    );
    await expect(page.getByRole('alert')).toContainText(
      'Your picks haven’t changed.',
    );
    apple.override = undefined;
    await button(page, 'Try again').click();
    await expect(
      heading(page, 'Added 7 songs from “Quiet Sunday”'),
    ).toBeVisible();
  });

  test('a failure after she has moved on', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    apple.override = () => held.then(() => 'offline');
    await button(page, 'Add Quiet Sunday').click();
    await expect(heading(page, 'Adding “Quiet Sunday”')).toBeVisible();
    await page.getByRole('link', { name: 'Search', exact: true }).click();
    await expect(page).toHaveTitle('Find music – Playlister');
    release();
    await expect(page.getByRole('alert')).toContainText(
      '“Quiet Sunday” wasn’t added',
    );
  });
});

test.describe('accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await mockApple(page);
    await startSignedIn(page);
  });

  for (const [name, viewport] of Object.entries(sizes)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await page.goto('./#playlists');
        await expect(button(page, 'Add Quiet Sunday')).toBeVisible();
        await checkAccessibility(page);
        await button(page, 'Add Quiet Sunday').click();
        await expect(
          heading(page, 'Added 7 songs from “Quiet Sunday”'),
        ).toBeVisible();
        await checkAccessibility(page);
      });
    }

    test(`by keyboard alone on ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('./#playlists');
      await tabTo(page, button(page, 'Add Quiet Sunday'));
      await page.keyboard.press('Enter');
      await expect(
        heading(page, 'Added 7 songs from “Quiet Sunday”'),
      ).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      await tabTo(page, button(page, 'Undo'));
      await page.keyboard.press('Enter');
      await expect(page.locator('.toast')).toContainText('Put back');
    });
  }
});
