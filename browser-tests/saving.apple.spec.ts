import { expect, type Page, test } from '@playwright/test';
import { type MockApple, mockApple } from './mockApple.ts';

// This build has a made-up Apple token, and Apple is mocked.

let apple: MockApple;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  await page.goto('./');
  await button(page, 'Sign in to Apple Music').click();
  await page.getByRole('searchbox').fill('real');
  await button(page, 'Add all 3 songs on Real Album').click();
  await button(page, 'Shuffle 3 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const nameBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Playlist name' });
/** "Real Song 2" has the ID 902. */
const orderShown = async (page: Page) =>
  (await page.getByRole('main').locator('ol .name').allTextContents()).map(
    (title) => title.replace('Real Song ', '90'),
  );

test('saves once, in the order shown, then says how to play it', async ({
  page,
}) => {
  await nameBox(page).fill('For the car');
  const songIds = await orderShown(page);
  await button(page, 'Save playlist').dblclick();
  await expect(heading(page)).toHaveText('“For the car” is saved');
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveTitle('Saved – Playlister');
  await expect(page.getByText('Make sure shuffle is off')).toBeVisible();
  await expect(page.getByText('Clear out old ones')).toBeVisible();
  expect(apple.created).toEqual([{ name: 'For the car', songIds }]);

  await button(page, 'Shuffle these again').click();
  await expect(nameBox(page)).toHaveValue('For the car 2');
  expect(await orderShown(page)).not.toEqual(songIds);
});

test('a failed save keeps her work, and can be tried again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await nameBox(page).fill('For the car');
  const songIds = await orderShown(page);
  const alert = page.getByRole('alert');
  apple.personalStatus = 500;
  for (const _attempt of [1, 2]) {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await button(page, 'Save playlist').click();
    await expect(alert).toContainText('Your playlist wasn’t saved');
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Save playlist')).toBeFocused();
  }
  await expect(nameBox(page)).toHaveValue('For the car');
  expect(await orderShown(page)).toEqual(songIds);
  expect(apple.created).toEqual([]);

  apple.personalStatus = 200;
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toHaveText('“For the car” is saved');
  expect(apple.created).toEqual([{ name: 'For the car', songIds }]);
});

test('an expired sign-in is put right without saving by itself', async ({
  page,
}) => {
  const songIds = await orderShown(page);
  await page.evaluate(() => localStorage.removeItem('mock-musickit-user'));
  await button(page, 'Save playlist').click();
  await expect(page.getByRole('alert')).toContainText('Sign in again, then');
  await button(page, 'Sign in to Apple Music').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(heading(page)).toHaveText('Here’s your mix');
  await expect(heading(page)).toBeFocused();
  expect(await orderShown(page)).toEqual(songIds);
  expect(apple.created).toEqual([]);
});

test('a lost reply sends her to look, and is remembered', async ({ page }) => {
  const name = await nameBox(page).inputValue();
  apple.createStatus = 'lost';
  await button(page, 'Save playlist').click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('We can’t tell if that saved');
  await expect(alert).toContainText(`Look for “${name}” in the Music app`);
  await page.reload();
  await expect(alert).toContainText('We can’t tell if that saved');
  await button(page, 'Shuffle again').click();
  await expect(nameBox(page)).toHaveValue(`${name} 2`);
});

/** Holds back the reply to a save until the returned function is called. */
async function holdSave(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('https://api.music.apple.com/v1/me/**', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  return release;
}

test('closing the page during a save is noticed next time', async ({
  page,
}) => {
  await nameBox(page).fill('For the car');
  await holdSave(page);
  await button(page, 'Save playlist').click();
  await expect(button(page, 'Saving…')).toBeFocused();
  await expect(button(page, 'Shuffle again')).toHaveCount(0);
  // Browsers differ over whether the page hears that its request was cancelled,
  // which decides the exact words.
  const message = page.getByRole('alert').filter({ hasText: 'We can’t tell' });
  await page.reload();
  await expect(message).toContainText('For the car');
  await page.goto('about:blank');
  await page.goto('./#search');
  await expect(page).toHaveTitle('Find music – Playlister');
  await expect(message).toContainText('For the car');
  await message.getByRole('button', { name: 'Dismiss' }).click();
  await page.reload();
  await expect(page).toHaveTitle('Find music – Playlister');
  await expect(message).toHaveCount(0);
});

test('a save that finishes on another screen is still announced', async ({
  page,
}) => {
  await nameBox(page).fill('For the car');
  const release = await holdSave(page);
  await button(page, 'Save playlist').click();
  await page.goBack();
  await expect(page).toHaveTitle('Find music – Playlister');
  release();
  await expect(
    page.getByRole('heading', { name: '“For the car” is saved' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'What to do next' }).click();
  await expect(heading(page)).toHaveText('“For the car” is saved');
});

test('a save left behind by signing out leaves her newer mix alone', async ({
  page,
}) => {
  await nameBox(page).fill('For the car');
  const songIds = await orderShown(page);
  const release = await holdSave(page);
  await button(page, 'Save playlist').click();
  await button(page, 'Sign out').click();
  await button(page, 'Sign in to Apple Music').click();
  await expect(page).toHaveTitle('Find music – Playlister');
  await button(page, 'Shuffle 3 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await expect(page.getByRole('alert')).toContainText(
    '“For the car” was saved',
  );
  await nameBox(page).fill('Second');
  const newer = await orderShown(page);

  release();
  await expect
    .poll(() => apple.created)
    .toEqual([{ name: 'For the car', songIds }]);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL(/#shuffle$/);
  await page.reload();
  await expect(nameBox(page)).toHaveValue('Second');
  expect(await orderShown(page)).toEqual(newer);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a new mix cannot be started while another save is running', async ({
  page,
}) => {
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  await button(page, 'Shuffle these again').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  const release = await holdSave(page);
  await button(page, 'Save playlist').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await page.goBack();
  await expect(heading(page)).toContainText('is saved');
  await expect(button(page, 'Start a new mix')).toHaveCount(0);
  release();
  await expect(button(page, 'Start a new mix')).toBeVisible();
});
