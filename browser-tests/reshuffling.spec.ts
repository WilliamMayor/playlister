import { expect, type Page, test } from '@playwright/test';
import {
  checkAccessibility,
  findCovered,
  sizes,
  tabTo,
} from './accessibility.ts';
import { type MockApple, mockApple, startSignedIn } from './mockApple.ts';

let apple: MockApple;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  await startSignedIn(page);
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const message = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const nameBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Playlist name' });
const order = (page: Page) =>
  page.getByRole('main').locator('ol .name').allTextContents();
const toast = (page: Page) => page.locator('.toast');

/** Leaves her on Your playlists with 8 picks, and a mix with its own name. */
async function mixAnAlbum(page: Page) {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Shuffle 8 songs').click();
  await nameBox(page).fill('For the car');
  const songs = await order(page);
  await page.goBack();
  await page.getByRole('link', { name: 'Your playlists', exact: true }).click();
  await expect(button(page, 'Reshuffle Quiet Sunday')).toBeVisible();
  return songs;
}

test('one press makes a mix of only that playlist, and Undo brings back the last one', async ({
  page,
}) => {
  const earlier = await mixAnAlbum(page);
  await expect(
    page.getByText('Saving always makes a new playlist.'),
  ).toBeVisible();
  await button(page, 'Reshuffle Quiet Sunday').click();

  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(title(page)).toBeFocused();
  await expect(page).toHaveTitle('Shuffle – Playlister');
  const first = await order(page);
  expect(first).toHaveLength(7);
  for (const song of first) expect(earlier).not.toContain(song);
  await expect(nameBox(page)).toHaveValue(/^Quiet Sunday \d+ \w+$/);
  await expect(page.getByText('This saves as a new playlist.')).toBeVisible();
  await expect(toast(page)).toContainText('Replaced your 8 picks');

  await expect(message(page, '1 song can’t be used')).toBeVisible();
  const unusable = page.getByRole('list', { name: 'Songs that can’t be used' });
  await expect(unusable).toBeHidden();
  await page.getByText('Show the song').click();
  await expect(unusable.getByRole('listitem')).toHaveText([
    'Rainy WindowThe Made-Up Band',
  ]);

  await button(page, 'Shuffle again').click();
  expect(await order(page)).not.toEqual(first);
  await expect(message(page, '1 song can’t be used')).toBeVisible();

  await button(page, 'Undo').click();
  await expect(page).toHaveTitle('Your playlists – Playlister');
  await expect(title(page)).toBeFocused();
  await expect(toast(page)).toContainText('Put back');
  await button(page, 'Dismiss').click();
  // Shuffle's place in the history has gone, and its mix is the earlier one.
  await page.goBack();
  await expect(page).toHaveTitle('Your playlists – Playlister');
  await page.goto('./#shuffle');
  expect(await order(page)).toEqual(earlier);
  await expect(nameBox(page)).toHaveValue('For the car');
  await expect(message(page, '1 song can’t be used')).toBeHidden();
});

test('with no picks to lose, there is nothing to undo', async ({ page }) => {
  await page.goto('./#playlists');
  await button(page, 'Reshuffle Quiet Sunday').click();
  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(toast(page)).toHaveCount(0);
  await button(page, 'Save playlist').click();
  await expect(title(page)).toContainText('is saved');
  // What was left out was about the visit to Shuffle that has ended.
  await page.goBack();
  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(message(page, '1 song can’t be used')).toHaveCount(0);
});

test('offline, then trying again', async ({ page }) => {
  await mixAnAlbum(page);
  apple.override = () => 'offline';
  await button(page, 'Reshuffle Quiet Sunday').click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('“Quiet Sunday” wasn’t reshuffled');
  await expect(alert).toContainText('Your picks haven’t changed.');
  await expect(title(page)).toBeFocused();
  apple.override = undefined;
  await button(page, 'Try again').click();
  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(toast(page)).toContainText('Replaced your 8 picks');
});

test('adding a playlist takes the place of what was said about reshuffling', async ({
  page,
}) => {
  await page.goto('./#playlists');
  await expect(button(page, 'Reshuffle Quiet Sunday')).toBeVisible();
  apple.override = () => 'offline';
  await button(page, 'Reshuffle Quiet Sunday').click();
  await expect(message(page, '“Quiet Sunday” wasn’t reshuffled')).toBeVisible();
  apple.override = undefined;
  await button(page, 'Add Quiet Sunday').click();
  await expect(
    message(page, 'Added 7 songs from “Quiet Sunday”'),
  ).toBeVisible();
  await expect(message(page, '“Quiet Sunday” wasn’t reshuffled')).toBeHidden();
});

test('the buttons go under the name on a phone, and beside it when wider', async ({
  page,
}) => {
  const isUnder = async () => {
    const name = await page
      .getByText('Quiet Sunday', { exact: true })
      .boundingBox();
    const press = await button(page, 'Reshuffle Quiet Sunday').boundingBox();
    if (!name || !press) throw new Error('Not on screen.');
    expect(press.height).toBeGreaterThanOrEqual(44);
    return press.y >= name.y + name.height;
  };
  await page.setViewportSize(sizes['a small phone']);
  await page.goto('./#playlists');
  await expect(button(page, 'Reshuffle Quiet Sunday')).toBeVisible();
  expect(await isUnder()).toBe(true);
  await page.setViewportSize({ width: 768, height: 1024 });
  expect(await isUnder()).toBe(false);
});

for (const [name, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults by keyboard alone on ${name}, ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await mixAnAlbum(page);
      await page.setViewportSize(viewport);
      await checkAccessibility(page);
      await tabTo(page, button(page, 'Reshuffle Quiet Sunday'));
      await page.keyboard.press('Tab');
      await expect(button(page, 'Add Quiet Sunday')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
      await expect(title(page)).toHaveText('Here’s your mix');
      await expect(title(page)).toBeFocused();
      await checkAccessibility(page);
      await tabTo(page, page.locator('summary', { hasText: 'Show the song' }));
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('list', { name: 'Songs that can’t be used' }),
      ).toBeVisible();
      await checkAccessibility(page);
      await page.screenshot({
        path: `test-results/reshuffling/${name}-${colorScheme}.png`,
      });
      // The Undo message is above the player here.
      const songs = page.locator('ol .play');
      await tabTo(page, songs.first());
      for (let index = 0; index < (await songs.count()); index++) {
        await expect(songs.nth(index)).toBeFocused();
        expect(await findCovered(page)).toBe('');
        await page.keyboard.press('ArrowDown');
      }
      await tabTo(page, button(page, 'Undo'));
      await page.keyboard.press('Enter');
      await expect(page).toHaveTitle('Your playlists – Playlister');
      await expect(title(page)).toBeFocused();
      await checkAccessibility(page);
    });
  }
}
