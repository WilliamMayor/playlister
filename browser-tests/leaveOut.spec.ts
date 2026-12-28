import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import {
  holdSave,
  type MockApple,
  mockApple,
  startSignedIn,
} from './mockApple.ts';
import { openOptions } from './shuffleOptions.ts';

const NIGHT = 'Night Bus: Live at the Pier';
/** Among ordinary songs, two that only sound like what she leaves out. */
const titles: Record<string, string> = {
  'Harbour Lights 1': 'Live Forever',
  'Harbour Lights 2': 'Cover Me',
  'Harbour Lights 3': 'Anchor (Ao Vivo)',
  'Harbour Lights 4': 'Gulls (Karaoke Version)',
};

let apple: MockApple;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  apple.edit = ({ attributes: { name, albumName } }) => ({
    name: name === 'Night Bus' ? NIGHT : (titles[name] ?? name),
    ...(albumName === 'Night Bus' && { albumName: NIGHT }),
  });
  await startSignedIn(page);
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const box = (page: Page, name: 'Live recordings' | 'Covers') =>
  page.getByRole('checkbox', { name, exact: true });
const order = (page: Page) =>
  page.getByRole('main').locator('ol .name').allTextContents();
const spoken = (page: Page, text: string) =>
  expect(page.locator('p[role=status]')).toHaveText(text);

/** 8 songs on Harbour Lights, one live and one karaoke, then 6 live ones. */
async function openShuffle(page: Page) {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, `Add all 6 songs on ${NIGHT}`).click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 14 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await openOptions(page);
}

/** One ordinary song and one live one. */
async function openTwoSongs(page: Page, title = 'Here’s your mix') {
  await page.goto('./#search/lanterns');
  await button(page, 'Show all songs').click();
  await button(page, 'Add Live Forever').click();
  await button(page, 'Add Anchor (Ao Vivo)').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 2 songs').click();
  await expect(heading(page)).toHaveText(title);
  await openOptions(page);
}

test('live recordings and covers are left out, listed and brought back', async ({
  page,
}) => {
  await openShuffle(page);
  await expect(box(page, 'Live recordings')).not.toBeChecked();
  await expect(box(page, 'Covers')).not.toBeChecked();
  await expect(box(page, 'Covers')).toHaveAccessibleDescription(
    /Most covers aren’t labelled, so they stay in\.$/,
  );
  expect(await order(page)).toHaveLength(14);

  await page.getByText('Live recordings', { exact: true }).click();
  await spoken(page, '7 live recordings left out. Shuffled again, 7 songs.');
  await expect(box(page, 'Live recordings')).toHaveAccessibleDescription(
    /7 left out\.$/,
  );
  await page.getByText('7 songs left out').click();
  const main = page.getByRole('main');
  await expect(
    main.getByText('“Anchor (Ao Vivo)” is labelled live in its title.'),
  ).toBeVisible();
  await expect(
    main.getByText(`“Night Bus 1” is on ${NIGHT}, an album labelled live.`),
  ).toBeVisible();

  // The list stays open.
  await box(page, 'Covers').check();
  await spoken(page, '1 cover left out. Shuffled again, 6 songs.');
  await expect(page.getByRole('list', { name: 'Covers' })).toHaveText(
    '“Gulls (Karaoke Version)” is labelled as karaoke in its title.',
  );
  const kept = await order(page);
  const ids: Record<string, string> = {
    'Live Forever': '101',
    'Cover Me': '102',
    'Harbour Lights 5': '105',
    'Harbour Lights 6': '106',
    'Harbour Lights 7': '107',
    'Harbour Lights 8': '108',
  };
  expect([...kept].sort()).toEqual(Object.keys(ids).sort());

  await page.reload();
  await openOptions(page);
  await expect(box(page, 'Live recordings')).toBeChecked();
  await expect(box(page, 'Covers')).toBeChecked();
  expect(await order(page)).toEqual(kept);

  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  expect(apple.created.map(({ songIds }) => songIds)).toEqual([
    kept.map((title) => ids[title]),
  ]);
  await page.goBack();
  await openOptions(page);

  await box(page, 'Live recordings').uncheck();
  await spoken(page, 'Live recordings are back in. Shuffled again, 13 songs.');
  await box(page, 'Covers').uncheck();
  expect(await order(page)).toHaveLength(14);
  await page.goto('./#picks');
  await expect(button(page, 'Shuffle 14 songs')).toBeVisible();
});

test('a choice that takes nothing out keeps the order', async ({ page }) => {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 7 songs on Kitchen Disco').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 7 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await openOptions(page);
  const before = await order(page);
  await box(page, 'Covers').check();
  await spoken(
    page,
    'None of these songs are labelled as covers. The order hasn’t changed.',
  );
  await expect(box(page, 'Covers')).toHaveAccessibleDescription(
    /None of these songs have one of those labels\.$/,
  );
  expect(await order(page)).toEqual(before);
});

test('the choices outlast starting a new mix', async ({ page }) => {
  await openShuffle(page);
  await box(page, 'Covers').check();
  await button(page, 'Save playlist').click();
  await button(page, 'Start a new mix').click();
  await openShuffle(page);
  await expect(box(page, 'Covers')).toBeChecked();
  expect(await order(page)).toHaveLength(13);
});

test('neither can be changed while saving', async ({ page }) => {
  await openShuffle(page);
  await holdSave(page);
  await button(page, 'Save playlist').click();
  const live = box(page, 'Live recordings');
  await expect(live).toHaveAttribute('aria-disabled', 'true');
  // Playwright won't press what is marked as disabled, but she can.
  await live.click({ force: true });
  await expect(live).not.toBeChecked();
});

test('too few songs left is explained, and can be undone', async ({ page }) => {
  await openTwoSongs(page);
  await page.getByRole('textbox', { name: 'Playlist name' }).fill('For Mum');
  await box(page, 'Live recordings').check();
  await expect(heading(page)).toHaveText('Not enough songs for a mix');
  await spoken(
    page,
    'Only “Live Forever” is left. That’s after leaving out live recordings. A mix needs at least two songs. Untick a choice below, or add more music.',
  );
  await expect(button(page, 'Save playlist')).toHaveCount(0);
  await expect(button(page, 'Shuffle again')).toHaveCount(0);
  await page.reload();
  await expect(heading(page)).toHaveText('Not enough songs for a mix');
  await page.getByRole('link', { name: 'Add more music' }).click();
  await expect(page).toHaveURL(/#search$/);
  await page.goBack();
  await box(page, 'Live recordings').uncheck();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await expect(
    page.getByRole('textbox', { name: 'Playlist name' }),
  ).toHaveValue('For Mum');
  expect(await order(page)).toHaveLength(2);
});

test.describe('the list on a wide window', () => {
  const list = (page: Page) =>
    page.locator('details', { hasText: '8 songs left out' });

  async function openList(page: Page) {
    await openShuffle(page);
    await box(page, 'Live recordings').check();
    await box(page, 'Covers').check();
    await list(page).locator('summary').click();
    await expect(list(page).locator('li')).toHaveCount(8);
  }

  async function expectButtonsInView(page: Page) {
    for (const name of ['Shuffle again', 'Save playlist']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
      await button(page, name).click({ trial: true });
    }
  }

  test('shows every line at once, with the buttons in view', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openShuffle(page);
    await expectButtonsInView(page);
    await page.goto('./#picks');
    await button(page, 'Clear all').click();
    await openList(page);
    // Reaching the boxes can scroll the page, by an amount that varies.
    await page.evaluate(() => scrollTo(0, 0));
    for (const line of await list(page).locator('li').all()) {
      await expect(line).toBeInViewport({ ratio: 1 });
    }
    await expectButtonsInView(page);
  });

  // The smallest wide layout, on a window short enough that the list runs off it.
  test('scrolls with the page, by keyboard too', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 400 });
    await openList(page);
    const last = list(page).locator('li').last();
    await expect(last).not.toBeInViewport();
    // Before checking the buttons, because Playwright scrolls to what it clicks.
    const before = await page.evaluate(() => scrollY);
    await expect(async () => {
      await page.keyboard.press('ArrowDown');
      await expect(last).toBeInViewport({ ratio: 1, timeout: 100 });
    }).toPass();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before);
    await expectButtonsInView(page);
    // More than once if need be: Chromium can ignore a key pressed just as the
    // scroll from an earlier one ends, on any page.
    await expect(async () => {
      await page.keyboard.press('End');
      await expect(page.getByRole('contentinfo')).toBeInViewport({
        timeout: 1000,
      });
    }).toPass();
    await expectButtonsInView(page);
  });

  test('can be seen and opened from partway down the songs', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 450 });
    await openShuffle(page);
    await box(page, 'Covers').check();
    await page.mouse.move(900, 300);
    await page.mouse.wheel(0, 350);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
    const list = page.locator('details:not(.options)');
    const summary = list.locator('summary');
    await expect(summary).toBeInViewport({ ratio: 1 });
    await summary.click();
    await expect(summary).toBeInViewport({ ratio: 1 });
    await expect(list.locator('li')).toBeInViewport({ ratio: 1 });
  });
});

test.describe('accessibility', () => {
  for (const [name, viewport] of Object.entries(sizes)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        const shoot = (step: string) =>
          page.screenshot({
            path: `test-results/leave-out/${name}-${colorScheme}-${step}.png`,
            fullPage: true,
          });
        await openShuffle(page);
        await checkAccessibility(page);
        await box(page, 'Live recordings').check();
        await box(page, 'Covers').check();
        await page.getByText('8 songs left out').click();
        await checkAccessibility(page);
        await shoot('list');
        await page.goto('./#picks');
        await button(page, 'Clear all').click();
        await openTwoSongs(page, 'Not enough songs for a mix');
        await checkAccessibility(page);
        await shoot('too-few');
      });
    }

    test(`by keyboard alone, keeping focus in view, on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openTwoSongs(page);
      const live = box(page, 'Live recordings');
      await tabTo(page, live);
      for (const title of ['Not enough songs for a mix', 'Here’s your mix']) {
        await page.keyboard.press('Space');
        await expect(heading(page)).toHaveText(title);
        await expect(live).toBeFocused();
        await expect(live).toBeInViewport({ ratio: 1 });
      }
      await tabTo(page, box(page, 'Covers'));
      await tabTo(page, button(page, 'Save playlist'));
    });
  }
});
