import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility } from './accessibility.ts';
import { type MockApple, mockApple, startSignedIn } from './mockApple.ts';

// This build has a made-up Apple token, and Apple is mocked.

let apple: MockApple;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  await startSignedIn(page);
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Your picks' });
const main = (page: Page) => page.getByRole('main');
const row = (page: Page, title: string) =>
  main(page).getByRole('listitem').filter({ hasText: title });

async function saveMix(page: Page) {
  await button(page, 'Shuffle 2 songs').click();
  await button(page, 'Save playlist').click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'is saved',
  );
}

test('a song that can’t be played is named, left out and never saved', async ({
  page,
}) => {
  apple.unplayable = [2];
  await page.goto('./#search/real');
  await expect(row(page, 'Real Song 2')).toContainText('Can’t be played');
  await expect(button(page, 'Add Real Song 1')).toBeVisible();
  await expect(button(page, 'Add Real Song 2')).toHaveCount(0);

  await button(page, 'Add all 3 songs on Real Album').click();
  await expect(page.locator('.toast')).toContainText(
    '1 song can’t be played. Added the rest of “Real Album”',
  );
  await expect(button(page, 'Remove 2 songs on Real Album')).toBeFocused();
  const words = '“Real Song 2” can’t be played.';
  await expect(page.locator('.album').getByText(words)).toBeVisible();
  await expect(panel(page).getByText(words)).toBeVisible();
  await checkAccessibility(page);

  await saveMix(page);
  expect(apple.created[0]?.songIds.toSorted()).toEqual(['901', '903']);
});

test('an album’s own screen counts only what can be played', async ({
  page,
}) => {
  apple.unplayable = [2];
  await page.goto('./#search/real');
  await page.getByRole('link', { name: 'Real Album', exact: true }).click();
  await expect(
    main(page).getByText('3 songs, 1 can’t be played', { exact: true }),
  ).toBeVisible();
  await expect(row(page, 'Real Song 2')).toContainText('Can’t be played');
  await expect(button(page, 'Add Real Song 2')).toHaveCount(0);
  await button(page, 'Add Real Song 1').click();
  await button(page, 'Add the other song').click();
  await expect(button(page, '2 added. Remove')).toBeFocused();
  await checkAccessibility(page);
  await button(page, '2 added. Remove').click();
  await button(page, 'Add 2 songs').click();

  await saveMix(page);
  expect(apple.created[0]?.songIds.toSorted()).toEqual(['901', '903']);
});

test('an album’s own screen still counts right after another tab changes her picks', async ({
  page,
}) => {
  apple.unplayable = [2];
  await page.goto('./#search/real');
  await page.getByRole('link', { name: 'Real Album', exact: true }).click();
  await expect(button(page, 'Add 2 songs')).toBeVisible();
  // The picks are read again, which forgets albums she has picked nothing from.
  await page.evaluate(() => dispatchEvent(new StorageEvent('storage')));
  await button(page, 'Add Real Song 1').click();
  await expect(button(page, 'Add the other song')).toBeVisible();
  await button(page, 'Add Real Song 3').click();
  await button(page, '2 added. Remove').click();
  await expect(button(page, 'Add 2 songs')).toBeVisible();
});

test('an album with nothing to play adds nothing and says so', async ({
  page,
}) => {
  apple.unplayable = [1, 2, 3];
  await page.goto('./#search/real');
  await button(page, 'Add all 3 songs on Real Album').click();
  await expect(
    main(page).getByText('Not added. It has no songs we can use.'),
  ).toBeVisible();
  await expect(panel(page).getByText('Nothing picked yet.')).toBeVisible();

  await page.getByRole('link', { name: 'Real Album', exact: true }).click();
  await expect(
    main(page).getByText('This album has no songs Playlister can use.'),
  ).toBeVisible();
  await expect(row(page, 'Can’t be played')).toHaveCount(3);
  await expect(main(page).getByRole('button', { name: /^Add/ })).toHaveCount(0);
  await checkAccessibility(page);
});
