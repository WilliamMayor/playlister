import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import {
  holdSave,
  type MockApple,
  mockApple,
  startSignedIn,
} from './mockApple.ts';
import { openOptions } from './shuffleOptions.ts';

let apple: MockApple;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  await startSignedIn(page);
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const method = (page: Page, name: 'Spread out' | 'Completely random') =>
  page
    .getByRole('group', { name: 'How to shuffle' })
    .getByRole('radio', { name, exact: true });
const order = (page: Page) =>
  page.getByRole('main').locator('ol .name').allTextContents();
const spoken = (page: Page, text: string) =>
  expect(page.locator('p[role=status]')).toHaveText(text);
const crowded = (page: Page) =>
  page.getByRole('heading', { name: 'Mostly one album' });

/** 8 songs from Harbour Lights, and one other, so the album is crowded. */
async function openShuffle(page: Page) {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Show all songs').click();
  await button(page, 'Add Night Bus 1').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 9 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await openOptions(page);
}

test('each choice gives a new order at once, and is remembered', async ({
  page,
}) => {
  await openShuffle(page);
  const spread = method(page, 'Spread out');
  const random = method(page, 'Completely random');
  await expect(spread).toBeChecked();
  await expect(random).not.toBeChecked();
  await expect(spread).toHaveAccessibleDescription(/apart where it can\.$/);
  await expect(random).toHaveAccessibleDescription(/can play in a row\.$/);
  const first = await order(page);

  await page.getByText('Completely random', { exact: true }).click();
  await expect(random).toBeChecked();
  await expect(spread).not.toBeChecked();
  await expect(random).toBeFocused();
  await spoken(page, 'Shuffled again, 9 songs.');
  const second = await order(page);
  expect(second).not.toEqual(first);
  expect([...second].sort()).toEqual([...first].sort());

  await page.reload();
  await openOptions(page);
  await expect(random).toBeChecked();
  expect(await order(page)).toEqual(second);
  await button(page, 'Shuffle again').click();
  await expect(random).toBeChecked();
  const third = await order(page);
  expect(third).not.toEqual(second);

  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  expect(apple.created.map(({ songIds }) => songIds)).toEqual([
    third.map((title) =>
      title.replace('Harbour Lights ', '10').replace('Night Bus ', '30'),
    ),
  ]);

  await page.goto('./#playlists');
  await button(page, 'Reshuffle Quiet Sunday').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await openOptions(page);
  await expect(random).toBeChecked();
});

test('only a spread out mix blames one album for songs going together', async ({
  page,
}) => {
  await openShuffle(page);
  await expect(crowded(page)).toBeVisible();
  await method(page, 'Completely random').check();
  await expect(crowded(page)).toHaveCount(0);
  for (let times = 0; times < 5; times++) {
    await button(page, 'Shuffle again').click();
    await expect(crowded(page)).toHaveCount(0);
  }
  await method(page, 'Spread out').check();
  await expect(crowded(page)).toBeVisible();
  // Not the message, which appears at the same moment.
  await spoken(page, 'Shuffled again, 9 songs.');
});

test('it cannot be changed while saving', async ({ page }) => {
  await openShuffle(page);
  const before = await order(page);
  await holdSave(page);
  await button(page, 'Save playlist').click();
  const spread = method(page, 'Spread out');
  const random = method(page, 'Completely random');
  await expect(random).toHaveAttribute('aria-disabled', 'true');
  // Playwright won't press what is marked as disabled, but she can.
  await random.click({ force: true });
  await expect(spread).toBeChecked();
  await spread.focus();
  await page.keyboard.press('ArrowDown');
  await expect(spread).toBeChecked();
  await expect(random).not.toBeChecked();
  expect(await order(page)).toEqual(before);
});

test('there is nothing to choose when no songs are left to shuffle', async ({
  page,
}) => {
  apple.edit = ({ attributes: { name } }) => ({ name: `${name} (Live)` });
  await page.goto('./#search/lanterns');
  await button(page, 'Show all songs').click();
  await button(page, 'Add Harbour Lights 1 (Live)').click();
  await button(page, 'Add Harbour Lights 2 (Live)').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 2 songs').click();
  await openOptions(page);
  await expect(method(page, 'Spread out')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Live recordings' }).check();
  await expect(heading(page)).toHaveText('Not enough songs for a mix');
  await expect(page.getByRole('radio')).toHaveCount(0);
});

for (const [name, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const shoot = (step: string) =>
        page.screenshot({
          path: `test-results/shuffle-method/${name}-${colorScheme}-${step}.png`,
        });
      await openShuffle(page);
      await method(page, 'Completely random').check();
      await checkAccessibility(page);
      await shoot('chosen');
      await holdSave(page);
      await button(page, 'Save playlist').click();
      await expect(button(page, 'Saving…')).toBeVisible();
      await checkAccessibility(page);
      await shoot('saving');
    });
  }

  test(`by keyboard alone, keeping focus in view, on ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openShuffle(page);
    const spread = method(page, 'Spread out');
    const random = method(page, 'Completely random');
    await tabTo(page, spread);
    // Each change also takes away or brings back the message above.
    for (const [key, chosen] of [
      ['ArrowDown', random],
      ['ArrowUp', spread],
    ] as const) {
      const before = await order(page);
      await page.keyboard.press(key);
      await expect(chosen).toBeChecked();
      await expect(chosen).toBeFocused();
      await expect(chosen).toBeInViewport({ ratio: 1 });
      expect(await order(page)).not.toEqual(before);
    }
    await tabTo(page, button(page, 'Shuffle again'));
    await tabTo(page, button(page, 'Save playlist'));
  });
}

test('the buttons stay in view on a laptop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openShuffle(page);
  for (const chosen of ['Completely random', 'Spread out'] as const) {
    await method(page, chosen).check();
    for (const name of ['Shuffle again', 'Save playlist']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
      await button(page, name).click({ trial: true });
    }
  }
});
