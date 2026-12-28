import { expect, type Locator, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import {
  finishSong,
  heard,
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

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const player = (page: Page) => page.getByRole('region', { name: 'Player' });
const songs = (page: Page) => page.getByRole('main').locator('ol .play');
const boxes = (page: Page) =>
  page.getByRole('main').locator('ol').getByRole('checkbox');
const numbers = (page: Page) => page.locator('ol .num').allTextContents();
const titles = (page: Page) => page.locator('ol .name').allTextContents();
const bars = (page: Page) => page.getByRole('main').locator('.strip i');
const spoken = (page: Page) => page.locator('p[role="status"]');
const topOf = async (locator: Locator) =>
  Math.round((await locator.boundingBox())?.y ?? Number.NaN);

/** "Kitchen Disco 7" has the ID 207. */
const toId = (title: string) =>
  title.replace('Harbour Lights ', '10').replace('Kitchen Disco ', '20');

async function openMix(page: Page) {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Add all 7 songs on Kitchen Disco').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 15 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
}

/** Leaves only the first songs on. */
async function turnOffFrom(page: Page, first: number) {
  for (let index = first; index < 15; index++) {
    await boxes(page).nth(index).uncheck();
  }
}

test('she can turn songs off and on, and only those that are on are saved', async ({
  page,
}) => {
  await openMix(page);
  const before = await titles(page);
  await expect(boxes(page)).toHaveCount(15);
  await expect(boxes(page).nth(2)).toBeChecked();
  await expect(bars(page)).toHaveCount(15);

  await boxes(page).nth(2).click();
  await boxes(page).nth(5).click();
  await expect(boxes(page).nth(2)).not.toBeChecked();
  await expect(boxes(page).nth(5)).toBeFocused();
  await expect(page.getByText(/^13 songs/)).toContainText(
    '2 more are turned off, so they won’t be saved.',
  );
  expect(await titles(page)).toEqual(before);
  const shown = ['1', '2', '–', '3', '4', '–', '5'];
  expect((await numbers(page)).slice(0, 7)).toEqual(shown);
  await expect(bars(page)).toHaveCount(13);

  await boxes(page).nth(5).click();
  await expect(page.getByText(/^14 songs/)).toContainText(
    '1 more is turned off, so it won’t be saved.',
  );

  await button(page, 'Save playlist').click();
  await expect(page.getByText('14 songs on Apple Music')).toBeVisible();
  await expect(bars(page)).toHaveCount(14);
  const expected = before.filter((_, index) => index !== 2).map(toId);
  expect(apple.created[0]?.songIds).toEqual(expected);
});

test('songs she turned off stay off, until she starts a new mix', async ({
  page,
}) => {
  await openMix(page);
  const [first = '', second = ''] = await titles(page);
  const off = async () =>
    (await page.locator('ol .row--out .name').allTextContents()).sort();
  const expected = [first, second].sort();
  await boxes(page).nth(0).uncheck();
  await boxes(page).nth(1).uncheck();

  await button(page, 'Shuffle again').click();
  expect(await off()).toEqual(expected);
  await expect(boxes(page).nth(13)).not.toBeChecked();
  await expect(boxes(page).nth(14)).not.toBeChecked();
  await openOptions(page);
  await page.getByRole('radio', { name: 'Completely random' }).check();
  await expect(spoken(page)).toHaveText('Shuffled again, 13 songs.');
  expect(await off()).toEqual(expected);
  await page.reload();
  await expect(boxes(page)).toHaveCount(15);
  expect(await off()).toEqual(expected);
  await page.goto('./#picks');
  await expect(
    page.getByText('15 songs', { exact: true }).first(),
  ).toBeVisible();

  await page.goto('./#shuffle');
  await button(page, 'Save playlist').click();
  await button(page, 'Start a new mix').click();
  await openMix(page);
  expect(await off()).toEqual([]);
});

test('by keyboard, the list is one Tab stop and each box is beside its song', async ({
  page,
}) => {
  await openMix(page);
  const [first, second] = await titles(page);
  await tabTo(page, songs(page).first());
  const { keyboard } = page;
  await keyboard.press('ArrowRight');
  await expect(boxes(page).first()).toBeFocused();
  await expect(boxes(page).first()).toHaveAccessibleName(
    `Include ${first}, ${first?.startsWith('Harbour') ? 'The Paper Kites Club' : 'Marla Quinn'}`,
  );
  await keyboard.press('ArrowRight');
  await expect(boxes(page).first()).toBeFocused();
  await keyboard.press('ArrowDown');
  await keyboard.press('Space');
  await expect(boxes(page).nth(1)).toBeFocused();
  await expect(boxes(page).nth(1)).not.toBeChecked();
  await expect(songs(page).nth(1)).toHaveAccessibleName(
    new RegExp(`^Play ${second} ?, turned off, (Marla|The Paper)`),
  );
  await expect(songs(page).nth(2)).toHaveAccessibleName(/^Play 2 ,/);

  // Out of the list and back again.
  await keyboard.press('Tab');
  await expect(page.locator('ol :focus')).toHaveCount(0);
  await keyboard.press('Shift+Tab');
  await expect(boxes(page).nth(1)).toBeFocused();
  await keyboard.press('Space');
  await expect(boxes(page).nth(1)).toBeChecked();
  await keyboard.press('End');
  await expect(boxes(page).last()).toBeFocused();
  await keyboard.press('ArrowLeft');
  await expect(songs(page).last()).toBeFocused();
  await keyboard.press('Home');
  await expect(songs(page).first()).toBeFocused();
  expect(await heard(page)).toBe('');
});

test('the box is a big target, and never plays the song', async ({ page }) => {
  await page.setViewportSize(sizes['a small phone']);
  await openMix(page);
  const row = page.locator('ol .row').nth(1);
  await row.scrollIntoViewIfNeeded();
  const target = await row.locator('.tick').boundingBox();
  const whole = await row.boundingBox();
  if (!target || !whole) throw new Error('Not on screen.');
  expect(target.width).toBeGreaterThanOrEqual(44);
  expect(Math.abs(target.height - whole.height)).toBeLessThanOrEqual(1);
  const { x, y, width, height } = target;
  const corners = [
    [x + 1, y + 2],
    [x + width - 1, y + height - 2],
    [x + 1, y + height - 2],
    [x + width - 1, y + 2],
  ] as const;
  let isOn = true;
  for (const [left, top] of corners) {
    await page.mouse.click(left, top);
    isOn = !isOn;
    await expect(boxes(page).nth(1)).toBeChecked({ checked: isOn });
  }
  expect(await heard(page)).toBe('');
  const height2 = (await row.boundingBox())?.height;
  expect(height2).toBe(whole.height);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true, viewport: sizes['a small phone'] });

  test('a tap turns a song off or on, and plays nothing', async ({ page }) => {
    await openMix(page);
    await boxes(page).nth(1).tap();
    await expect(boxes(page).nth(1)).not.toBeChecked();
    await expect(page.getByText('1 more is turned off')).toBeVisible();
    await boxes(page).nth(1).tap();
    await expect(boxes(page).nth(1)).toBeChecked();
    expect(await heard(page)).toBe('');
  });
});

test('the player passes over songs that are off, unless she presses one', async ({
  page,
}) => {
  await openMix(page);
  const ids = (await titles(page)).map(toId);
  const plays = (index: number) =>
    expect.poll(() => heard(page)).toBe(`${ids[index]} playing`);
  await boxes(page).nth(0).uncheck();
  await button(page, 'Play from the start').click();
  await plays(1);
  await expect(player(page)).toContainText('1 of 14 · ');

  // One that it had lined up to play next.
  await boxes(page).nth(2).uncheck();
  await plays(1);
  await finishSong(page);
  await plays(3);
  await expect(player(page)).toContainText('2 of 13 · ');
  await button(page, 'Previous song').click();
  await plays(1);
  await button(page, 'Next song').click();
  await plays(3);

  // Turning off the song that is playing doesn’t stop it.
  await boxes(page).nth(3).uncheck();
  await plays(3);
  await expect(player(page)).toContainText('Turned off · ');
  await expect(songs(page).nth(3)).toHaveAttribute('aria-current', 'true');
  await finishSong(page);
  await plays(4);

  await songs(page).nth(2).click();
  await plays(2);
  await expect(boxes(page).nth(2)).not.toBeChecked();
  await button(page, 'Next song').click();
  await plays(4);

  for (let index = 5; index < 15; index++) {
    await boxes(page).nth(index).uncheck();
  }
  await expect(button(page, 'Next song')).toBeDisabled();
  await finishSong(page);
  await expect(button(page, 'Play from the start')).toBeVisible();
  expect(await heard(page)).toBe('');
});

test('a song playing when the mix is saved stays with her on Saved', async ({
  page,
}) => {
  await openMix(page);
  await boxes(page).nth(1).uncheck();
  await songs(page).nth(3).click();
  await expect(player(page)).toContainText('3 of 14');
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  await expect(player(page)).toContainText('3 of 14');
  expect(await heard(page)).toContain('playing');
});

test('with fewer than two on, she is told why she can’t save', async ({
  page,
}) => {
  await openMix(page);
  const [only] = await titles(page);
  await turnOffFrom(page, 1);
  const words = `Only “${only}” is on. A mix needs at least two songs.`;
  await expect(page.locator('.tray__line')).toHaveText(words);
  await expect(spoken(page)).toHaveText(words);
  for (const name of ['Shuffle again', 'Save playlist']) {
    await expect(button(page, name)).toBeDisabled();
    await expect(button(page, name)).toHaveAccessibleDescription(words);
    await button(page, name).click({ force: true });
    await expect(spoken(page)).toHaveText(words);
  }
  await expect(heading(page)).toHaveText('Here’s your mix');
  expect(await titles(page)).toHaveLength(15);

  await boxes(page).first().uncheck();
  await expect(page.locator('.tray__line')).toHaveText(
    'Every song is off. A mix needs at least two songs.',
  );
  await expect(page.getByText('Every song is turned off.')).toBeVisible();
  await expect(button(page, 'Play from the start')).toBeDisabled();
  await button(page, 'Play from the start').click({ force: true });
  expect(await heard(page)).toBe('');
  await checkAccessibility(page);

  await boxes(page).nth(4).check();
  await boxes(page).nth(8).check();
  await expect(page.locator('.tray__line')).toHaveCount(0);
  await button(page, 'Save playlist').click();
  await expect(page.getByText('2 songs on Apple Music')).toBeVisible();
});

test('boxes can’t be changed while a save is running', async ({ page }) => {
  await openMix(page);
  await boxes(page).nth(1).uncheck();
  const release = await holdSave(page);
  await button(page, 'Save playlist').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await expect(boxes(page).nth(0)).toBeDisabled();
  await boxes(page).nth(0).click({ force: true });
  await boxes(page).nth(1).click({ force: true });
  await page.keyboard.press('Space');
  await expect(boxes(page).nth(0)).toBeChecked();
  await expect(boxes(page).nth(1)).not.toBeChecked();
  release();
  await expect(page.getByText('14 songs on Apple Music')).toBeVisible();
});

test('a mix stored by an earlier version opens with every song on', async ({
  page,
}) => {
  await openMix(page);
  const before = await titles(page);
  await page.evaluate(() => {
    const key = 'playlister:mix:apple';
    const stored = JSON.parse(localStorage[key]);
    delete stored.mix.startedOff;
    localStorage[key] = JSON.stringify(stored);
  });
  await page.reload();
  await expect(boxes(page)).toHaveCount(15);
  expect(await titles(page)).toEqual(before);
  await expect(page.locator('ol .row--out')).toHaveCount(0);
});

for (const [name, viewport] of Object.entries(sizes)) {
  // Chrome keeps the page still by itself, but Safari doesn’t.
  for (const anchoring of ['auto', 'none']) {
    test(`ticking never moves her place on ${name}, with anchoring ${anchoring}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openMix(page);
      await page.addStyleTag({
        content: `html { overflow-anchor: ${anchoring} }`,
      });
      const box = boxes(page).nth(8);
      await box.evaluate((element) =>
        element.scrollIntoView({ block: 'center' }),
      );
      const others = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14];
      await box.click();
      for (const isOn of [false, true]) {
        for (const index of others) {
          const other = boxes(page).nth(index);
          // Not by pressing, which would scroll to it.
          const before = await topOf(other);
          await other.evaluate((element) => (element as HTMLElement).click());
          await expect(other).toBeChecked({ checked: isOn });
          await expect
            .poll(async () => Math.abs((await topOf(other)) - before))
            .toBeLessThanOrEqual(1);
        }
      }
    });
  }
}

for (const [name, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`off songs are usable on ${name}, ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize(viewport);
      await openMix(page);
      const ids = (await titles(page)).map(toId);
      apple.playbackErrors = { [ids[1] ?? '']: 'CONTENT_UNAVAILABLE' };
      await boxes(page).nth(3).uncheck();
      await songs(page).nth(1).click();
      await expect(songs(page).nth(1)).toBeDisabled();
      await boxes(page).nth(1).uncheck();
      await boxes(page).nth(2).uncheck();
      await expect(player(page)).toContainText('Turned off');
      await checkAccessibility(page);
      await page.locator('ol').scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `test-results/turning-off/${viewport.width}-${colorScheme}.png`,
      });
    });
  }
}

test('each tick is quick with 1,000 songs', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await page.evaluate(() => {
    const items = Array.from({ length: 1000 }, (_, index) => ({
      song: {
        id: `s${index}`,
        title: `Song ${index}`,
        artist: `Artist ${index % 90}`,
        albumId: `a${index % 120}`,
        albumTitle: `Album ${index % 120}`,
      },
    }));
    const picks = { version: 1, items, albums: [] };
    localStorage['playlister:picks:apple'] = JSON.stringify(picks);
  });
  await page.reload();
  await page.goto('./#shuffle');
  await expect(boxes(page)).toHaveCount(1000);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const times = await page.evaluate(async () => {
    const all = document.querySelectorAll<HTMLInputElement>('ol .check');
    const found: { row: number; rest: number }[] = [];
    for (let index = 1; index <= 8; index++) {
      const box = all[index];
      if (!box) throw new Error('No such box.');
      const last = document.querySelector('ol li:last-child .num');
      const start = performance.now();
      box.click();
      // The row has been drawn by the time the frame after next begins.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => setTimeout(resolve));
      const row = performance.now() - start;
      if (!box.closest('.row--out')) throw new Error('The row is not drawn.');
      while (last?.textContent !== String(1000 - index)) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      found.push({ row, rest: performance.now() - start });
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return found;
  });
  const middle = (part: 'row' | 'rest') =>
    times.map((time) => time[part]).sort((a, b) => a - b)[4] ?? 0;
  // Generous, as other tests run beside this one.
  expect(middle('row')).toBeLessThan(400);
  expect(middle('rest')).toBeLessThan(1500);
});
