import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import { type MockItunes, mockItunes, usualReply } from './mockItunes.ts';
import { startInDemo } from './startInDemo.ts';

let itunes: MockItunes;

test.beforeEach(async ({ page }) => {
  itunes = await mockItunes(page);
  await startInDemo(page);
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const nameBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Playlist name' });
const order = (page: Page) =>
  page.getByRole('main').locator('ol .name').allTextContents();

async function search(page: Page) {
  await page.goto('./');
  await page
    .getByRole('searchbox', { name: 'Search artists, albums and songs' })
    .fill('lanterns');
  await expect(page.getByRole('heading', { name: 'Albums' })).toBeVisible();
}

async function pickTwoAlbums(page: Page) {
  await search(page);
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Add all 7 songs on Kitchen Disco').click();
  await button(page, 'Shuffle 15 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
}

/** What Saved shows only as colours. Stored data has the order itself. */
const lastSave = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage['playlister:mix:demo'] ?? '{}').lastSave,
  );

/**
 * Changes what the browser has stored, then reloads. The demo's saves always
 * work, so this is how to see what is kept after one that didn't.
 */
async function reopenWith(page: Page, changes: object) {
  await page.evaluate((extra) => {
    const key = 'playlister:mix:demo';
    const stored = JSON.parse(localStorage[key]);
    localStorage[key] = JSON.stringify({ ...stored, ...extra });
  }, changes);
  await page.reload();
}

test('the whole journey, from a search to a saved playlist', async ({
  page,
}) => {
  await pickTwoAlbums(page);
  await expect(page).toHaveTitle('Shuffle – Playlister');
  await expect(heading(page)).toBeFocused();
  await expect(
    page.getByText('15 songs. Songs from the same album'),
  ).toBeVisible();
  await expect(nameBox(page)).toHaveValue(/^\d+ \w+ shuffle$/);
  const first = await order(page);
  expect(first).toHaveLength(15);

  await nameBox(page).fill('For the car');
  await button(page, 'Shuffle again').click();
  await expect(button(page, 'Shuffle again')).toBeFocused();
  await expect(page.getByText('Shuffled again')).toBeAttached();
  const second = await order(page);
  expect(second).not.toEqual(first);
  expect([...second].sort()).toEqual([...first].sort());
  await expect(nameBox(page)).toHaveValue('For the car');

  await button(page, 'Save playlist').click();
  await expect(heading(page)).toHaveText('That’s the end of the demo');
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveTitle('End of the demo – Playlister');
  await expect(
    page.getByRole('heading', { name: 'Nothing was saved to Apple Music' }),
  ).toBeVisible();
  await expect(
    page.getByRole('main').getByText('“For the car” would now be'),
  ).toBeVisible();
  await expect(page.getByText('keep shuffle off')).toBeVisible();
  await expect(page.getByText('remove old ones')).toBeVisible();
  const saved = await lastSave(page);
  expect(saved.songs.map(({ title }: { title: string }) => title)).toEqual(
    second,
  );

  await page.goBack();
  await expect(nameBox(page)).toHaveValue('For the car 2');
  expect(await order(page)).toEqual(second);
});

test('double-clicking Save makes one playlist', async ({ page }) => {
  await pickTwoAlbums(page);
  const before = await page.evaluate(() => history.length);
  await button(page, 'Save playlist').dblclick();
  await expect(heading(page)).toHaveText('That’s the end of the demo');
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await page.goBack();
  // A second playlist would have used up "2".
  await expect(nameBox(page)).toHaveValue(/ shuffle 2$/);
});

test('the second click of a slower double-click does not leave the demo', async ({
  page,
}) => {
  // Where the last screen's buttons take the place of Save.
  await page.setViewportSize({ width: 1280, height: 800 });
  await pickTwoAlbums(page);
  const box = await button(page, 'Save playlist').boundingBox();
  if (!box) throw new Error('Save is not on screen.');
  // Inside Save, and over "Leave demo" once the screen changes.
  for (const across of [0.2, 0.8]) {
    const at = [box.x + box.width * across, box.y + box.height / 2] as const;
    await page.mouse.click(...at);
    await page.waitForTimeout(150);
    await page.mouse.click(...at);
    await expect(heading(page)).toHaveText('That’s the end of the demo');
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/#saved$/);
    await page.goBack();
    await expect(heading(page)).toHaveText('Here’s your mix');
  }
});

test('a reload and Back keep the order, and a Shuffle button does not', async ({
  page,
}) => {
  await pickTwoAlbums(page);
  const first = await order(page);
  await page.reload();
  expect(await order(page)).toEqual(first);
  await page.goBack();
  await page.goForward();
  await expect(heading(page)).toHaveText('Here’s your mix');
  expect(await order(page)).toEqual(first);
  await page.goBack();
  await button(page, 'Shuffle 15 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
  expect(await order(page)).not.toEqual(first);
});

test('repeats left out are listed', async ({ page }) => {
  itunes.override = (url) =>
    usualReply(url).map((item) =>
      'trackId' in item && item.trackId === 401
        ? { ...item, trackName: 'The Best of June & the Lanterns 1' }
        : item,
    );
  await search(page);
  await button(page, 'Add all 7 songs on Wildflower Motorway').click();
  await button(page, 'Show all albums').click();
  await button(
    page,
    'Add all 3 songs on The Best of June & the Lanterns',
  ).click();
  await button(page, 'Shuffle 10 songs').click();
  await expect(page.getByText('9 songs')).toBeVisible();
  const repeat = page
    .getByRole('main')
    .getByText(
      'is on both Wildflower Motorway and The Best of June & the Lanterns. Left out the one on The Best of June & the Lanterns.',
    );
  await expect(repeat).toBeHidden();
  await page.getByText('1 repeat left out').click();
  await expect(repeat).toBeVisible();
});

test('mostly one album is explained', async ({ page }) => {
  await search(page);
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Show all songs').click();
  await button(page, 'Add Night Bus 1').click();
  await button(page, 'Shuffle 9 songs').click();
  await expect(
    page.getByRole('main').getByText('these songs are from Harbour Lights'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Add more music' }).click();
  await expect(page).toHaveURL(/#search\/lanterns$/);
});

test('an empty name is asked for', async ({ page }) => {
  await pickTwoAlbums(page);
  await nameBox(page).fill('');
  await button(page, 'Save playlist').click();
  await expect(nameBox(page)).toBeFocused();
  await expect(nameBox(page)).toHaveAccessibleDescription(
    /^Give your playlist a name/,
  );
  await expect(page).toHaveURL(/#shuffle$/);
});

test('an album still loading is not in the mix until she shuffles again', async ({
  page,
}) => {
  await search(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  itunes.override = (url) =>
    url.searchParams.get('id') === '3'
      ? held.then(() => usualReply(url))
      : undefined;
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Add all 6 songs on Night Bus').click();
  await button(page, 'Shuffle 8 songs').click();
  const main = page.getByRole('main');
  await expect(main.getByText('It’s still loading.')).toBeVisible();
  const first = await order(page);
  release();
  await expect(main.getByText('It’s in your picks now.')).toBeVisible();
  expect(await order(page)).toEqual(first);
  await button(page, 'Shuffle again').click();
  await expect(main.getByText('isn’t in this mix')).toBeHidden();
  expect(await order(page)).toHaveLength(14);
});

test('starting a new mix can be undone', async ({ page }) => {
  await pickTwoAlbums(page);
  await button(page, 'Save playlist').click();
  await button(page, 'Start a new mix').click();
  await expect(page).toHaveURL(/#search$/);
  await expect(heading(page)).toBeFocused();
  await expect(page.getByText('Nothing picked yet.')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(button(page, 'Shuffle 15 songs')).toBeVisible();
});

test('Saved offers another shuffle only while she has picks', async ({
  page,
}) => {
  await pickTwoAlbums(page);
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toHaveText('That’s the end of the demo');
  const save = await lastSave(page);
  await reopenWith(page, { lastSave: { ...save, simulated: false } });
  await expect(button(page, 'Shuffle these again')).toBeVisible();
  await page.goto('./#search');
  await button(page, 'Clear all').click();
  await page.goBack();
  await expect(heading(page)).toContainText('is saved');
  await expect(button(page, 'Shuffle these again')).toHaveCount(0);
});

test('the demo can be left from its last screen', async ({ page }) => {
  await pickTwoAlbums(page);
  await button(page, 'Save playlist').click();
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Leave demo' })
    .click();
  await expect(page).toHaveTitle('Welcome – Playlister');
});

test('with nothing to show, Shuffle and Saved go to Find', async ({ page }) => {
  for (const hash of ['#shuffle', '#saved']) {
    await page.goto('about:blank');
    await page.goto(`./${hash}`);
    await expect(page).toHaveURL(/#search$/);
    await expect(heading(page)).toHaveText('Find music');
  }
});

test('a save cut short is mentioned on every screen until dismissed', async ({
  page,
}) => {
  await pickTwoAlbums(page);
  await page.evaluate(() => {
    localStorage['playlister:saving:demo'] = '27 Dec shuffle';
  });
  await page.reload();
  const message = page.getByRole('alert').filter({
    hasText: 'We can’t tell if “27 Dec shuffle” was saved',
  });
  await expect(message).toBeVisible();
  await page.goBack();
  await expect(heading(page)).toHaveText('Find music');
  await expect(message).toBeVisible();
  await message.getByRole('button', { name: 'Dismiss' }).click();
  await expect(message).toBeHidden();
  await expect(heading(page)).toBeFocused();
  await page.reload();
  await expect(heading(page)).toHaveText('Find music');
  await expect(message).toBeHidden();
});

const partial = {
  kind: 'partial-save',
  name: 'For the car',
  nextName: 'For the car 2',
  saved: 100,
  total: 214,
};

test('part of a save is explained, and saving again clears it', async ({
  page,
}) => {
  await pickTwoAlbums(page);
  const before = await order(page);
  await reopenWith(page, { failure: partial });
  await expect(page.getByRole('alert')).toContainText(
    'We could only confirm the first 100 of 214 songs',
  );
  await expect(page.getByRole('alert').getByRole('button')).toHaveCount(0);
  expect(await order(page)).toEqual(before);
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toHaveText('That’s the end of the demo');
  await page.goBack();
  await expect(heading(page)).toHaveText('Here’s your mix');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('shuffling moves the songs, unless she prefers less motion', async ({
  page,
}) => {
  await pickTwoAlbums(page);
  const moving = () => page.evaluate(() => document.getAnimations().length);
  const shuffleAndCount = () =>
    page.evaluate(() => {
      const again = [...document.querySelectorAll('button')].find(
        ({ textContent }) => textContent === 'Shuffle again',
      );
      again?.click();
      return new Promise<number>((resolve) =>
        requestAnimationFrame(() => resolve(document.getAnimations().length)),
      );
    });
  await expect.poll(moving).toBe(0);
  expect(await shuffleAndCount()).toBeGreaterThan(15);
  await expect.poll(moving).toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await shuffleAndCount()).toBe(0);
});

test.describe('accessibility', () => {
  /** Picks on any size of window, where the buttons differ. */
  async function openShuffle(page: Page) {
    await search(page);
    await button(page, 'Add all 8 songs on Harbour Lights').click();
    await button(page, 'Show all songs').click();
    await button(page, 'Add Night Bus 1').click();
    await page.goto('./#picks');
    await button(page, 'Shuffle 9 songs').click();
    await expect(heading(page)).toHaveText('Here’s your mix');
  }

  for (const [name, viewport] of Object.entries(sizes)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await openShuffle(page);
        await checkAccessibility(page);

        await nameBox(page).fill('');
        await button(page, 'Save playlist').click();
        await checkAccessibility(page);
        await nameBox(page).fill('L'.repeat(80));
        await button(page, 'Save playlist').click();
        await expect(heading(page)).toHaveText('That’s the end of the demo');
        await checkAccessibility(page);

        const { lastSave } = await page.evaluate(() =>
          JSON.parse(localStorage['playlister:mix:demo']),
        );
        await reopenWith(page, {
          failure: partial,
          lastSave: { ...lastSave, simulated: false },
        });
        await expect(heading(page)).toContainText('is saved');
        await expect(page).toHaveTitle('Saved – Playlister');
        await expect(page.getByText('Make sure shuffle is off')).toBeVisible();
        await expect(page.getByText('Clear out old ones')).toBeVisible();
        await checkAccessibility(page);
        await page.goBack();
        await expect(page.getByRole('alert')).toBeVisible();
        await checkAccessibility(page);
      });
    }

    test(`by keyboard alone, with focus always in view, on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openShuffle(page);
      await tabTo(page, button(page, 'Shuffle again'));
      const before = await order(page);
      await page.keyboard.press('Enter');
      await expect.poll(() => order(page)).not.toEqual(before);
      await tabTo(page, button(page, 'Save playlist'));
      await page.keyboard.press('Enter');
      await expect(heading(page)).toHaveText('That’s the end of the demo');
      await tabTo(page, button(page, 'Start a new mix'));
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#search$/);
    });
  }
});
