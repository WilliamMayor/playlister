import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, tabTo } from './accessibility.ts';
import { mockApple, type Resource, startSignedIn } from './mockApple.ts';

const sizes = {
  'small-phone': { width: 320, height: 568 },
  phone: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1280, height: 800 },
};

/** Invented titles, in place of "Harbour Lights 1", for the screenshots. */
const titles: Record<string, string[]> = {
  'Harbour Lights': [
    'Low Tide',
    'Harbour Lights',
    'Salt on the Window',
    'Ferry Song',
    'Slow Weather',
    'Anchor',
    'Gulls',
    'Last Boat Home',
  ],
  'Kitchen Disco': [
    'Kettle On',
    'Two Left Feet',
    'Kitchen Disco',
    'Sunday Shoes',
    'Glitter in the Sink',
    'One More Song',
    'Lights Up',
  ],
  'Night Bus': [
    'N29',
    'Upper Deck',
    'Neon Rain',
    'Request Stop',
    'Window Seat',
    'Terminus',
  ],
  'Wildflower Motorway': [
    'Hard Shoulder',
    'Wildflower Motorway',
    'Services',
    'Junction Nine',
    'Cat’s Eyes',
    'Long Way Round',
    'Home by Ten',
  ],
  'The Best of June & the Lanterns': [
    'Wildflower Motorway',
    'Lantern Song',
    'Postcards',
  ],
  // The songs in her playlists.
  Postcards: [
    'Slow Coffee',
    'Second Post',
    'Blue Enamel',
    'Rain on the Greenhouse',
    'Half Past Ten',
    'Wool Socks',
    'The Long Lunch',
    'Lamplight',
    'Early Train',
    'Kite Weather',
  ],
};

function named({ attributes }: Resource) {
  const { albumName = '', trackNumber = 0 } = attributes;
  const name = titles[albumName]?.[trackNumber - 1];
  return name ? { name } : {};
}

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole('link', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });

// Leaves screenshots in test-results/journey/. Those in docs/screenshots/ are
// copies of some of them.
for (const [size, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`${size}, ${colorScheme}`, () => {
      test.use({ viewport, colorScheme });

      test('the whole journey by keyboard alone, with no faults on any screen', async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const apple = await mockApple(page);
        apple.edit = named;

        let step = 0;
        const check = async (screen: string) => {
          step++;
          await checkAccessibility(page);
          await page.screenshot({
            path: `test-results/journey/${size}-${colorScheme}-${step}-${screen}.png`,
          });
        };
        const press = async (name: string) => {
          await tabTo(page, button(page, name));
          await page.keyboard.press('Enter');
        };
        const follow = async (name: string) => {
          await tabTo(page, link(page, name));
          await page.keyboard.press('Enter');
        };
        const isWide = viewport.width >= 960;

        await page.goto('./');
        await expect(
          heading(page, 'Playlists that feel properly shuffled'),
        ).toBeVisible();
        await check('welcome');

        await expect(button(page, 'Sign in to Apple Music')).toBeVisible();
        await press('Sign in to Apple Music');
        await expect(heading(page, 'What do you want to hear?')).toBeVisible();
        await check('find');

        await tabTo(page, page.getByRole('searchbox'));
        await page.keyboard.type('lanterns');
        await expect(heading(page, 'Albums')).toBeVisible();
        await check('results');
        await press('Add all 8 songs on Harbour Lights');
        await press('Add all 7 songs on Kitchen Disco');
        await expect(
          page.getByText('Added “Kitchen Disco”').first(),
        ).toBeVisible();
        await check('results-picked');

        await tabTo(page, link(page, 'June & the Lanterns'), 'Shift+Tab');
        await page.keyboard.press('Enter');
        await expect(
          page.getByRole('main').getByText('2 albums, newest first'),
        ).toBeVisible();
        await check('artist');
        await follow('Wildflower Motorway');
        await expect(button(page, 'Add all 7 songs')).toBeVisible();
        await check('album');
        await press('Add all 7 songs');
        await tabTo(page, link(page, 'Search'), 'Shift+Tab');
        await page.keyboard.press('Enter');
        await expect(heading(page, 'Albums')).toBeVisible();
        await follow('Your playlists');
        await expect(button(page, 'Add Quiet Sunday')).toBeVisible();
        await check('playlists');
        await press('Add Quiet Sunday');
        await expect(
          heading(page, 'Added 7 songs from “Quiet Sunday”'),
        ).toBeVisible();
        await check('playlist-added');

        if (!isWide) {
          await follow('Review picks');
          await expect(page).toHaveTitle('Your picks – Playlister');
        }
        await check('picks');
        await press('Shuffle 29 songs');
        await expect(heading(page, 'Here’s your mix')).toBeVisible();
        await check('shuffle');
        await tabTo(page, page.locator('ol .play').first());
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await expect(page.getByText(/^3 of 29 · /)).toBeVisible();
        await check('playing');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Space');
        await expect(page.getByText(/^3 of 28 · /)).toBeVisible();
        await expect(page.getByText('1 more is turned off')).toBeVisible();
        await check('song-off');
        const addNew = page.getByRole('checkbox', { name: 'Add new songs' });
        await tabTo(page, addNew, 'Shift+Tab');
        await page.keyboard.press('Space');
        const badges = page.locator('ol .badge');
        await expect(badges.nth(3)).toBeAttached();
        await check('add-new-songs');
        // Back to the box she last used, then down past a new song.
        await tabTo(page, page.locator('ol [tabindex="0"]'));
        for (let count = 0; count < 5; count++) {
          await page.keyboard.press('ArrowDown');
        }
        await check('new-songs');
        await tabTo(page, button(page, 'Shuffle again'), 'Shift+Tab');
        await page.keyboard.press('Enter');
        await press('Save playlist');
        await expect(heading(page, 'When you play it')).toBeVisible();
        await check('saved');
        await press('Start a new mix');
        await expect(button(page, 'Undo')).toBeVisible();
        await check('new-mix');
      });
    });
  }
}

test('nothing keeps moving for someone who prefers less motion', async ({
  page,
}) => {
  const moving = () => page.evaluate(() => document.getAnimations().length);
  const apple = await mockApple(page);
  await startSignedIn(page);
  apple.override = () => new Promise(() => {});
  await page.goto('./#search/lanterns');
  await expect(page.locator('.skel').first()).toBeVisible();
  expect(await moving()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await moving()).toBe(0);

  apple.override = (url) =>
    url.pathname.endsWith('/tracks') ? new Promise(() => {}) : undefined;
  await page.reload();
  await button(page, 'Add all 6 songs on Night Bus').click();
  await expect(button(page, 'Stop adding Night Bus')).toBeVisible();
  expect(await moving()).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await moving()).toBeGreaterThan(0);
});

test('a message that arrives late does not cover the focused control', async ({
  page,
}) => {
  await page.setViewportSize(sizes.phone);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const apple = await mockApple(page);
  apple.override = (url) =>
    url.pathname.endsWith('/tracks') ? held.then(() => undefined) : undefined;
  await startSignedIn(page);
  await page.goto('./#search/lanterns');
  const add = button(page, 'Add all 6 songs on Night Bus');
  await tabTo(page, add);
  await page.keyboard.press('Enter');
  const focused = button(page, 'Stop adding Night Bus');
  // Where the message will be.
  await focused.evaluate((element) => {
    const { bottom } = element.getBoundingClientRect();
    scrollBy(0, bottom - innerHeight + 130);
  });
  release();
  const toast = page.locator('.toast');
  await expect(toast).toBeVisible();
  const message = await toast.boundingBox();
  const control = await page.locator(':focus').boundingBox();
  if (!message || !control) throw new Error('Not on screen.');
  expect(control.y + control.height).toBeLessThanOrEqual(message.y);
});

test('a message that arrives late does not pull her back to a box she tapped', async ({
  page,
}) => {
  await page.setViewportSize(sizes.phone);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const apple = await mockApple(page);
  apple.override = (url) =>
    url.pathname.endsWith('/tracks') ? held.then(() => undefined) : undefined;
  await startSignedIn(page);
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 6 songs on Night Bus').click();
  // Browsers match :focus-visible on a text box however it was focused.
  const box = page.getByRole('searchbox');
  await box.click();
  await page.mouse.wheel(0, 500);
  await expect(box).not.toBeInViewport();
  await expect(box).toBeFocused();
  const before = await page.evaluate(() => scrollY);
  release();
  await expect(page.locator('.toast')).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test('on a wide window, Save stays in view beside several messages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await mockApple(page);
  await startSignedIn(page);
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Show all songs').click();
  await button(page, 'Add Kitchen Disco 1').click();
  await button(page, 'Shuffle 9 songs').click();
  await expect(heading(page, 'Mostly one album')).toBeVisible();
  await page.evaluate(() => {
    const key = 'playlister:mix:apple';
    const failure = {
      kind: 'partial-save',
      name: 'For the car',
      nextName: 'For the car 2',
      saved: 100,
      total: 214,
    };
    const stored = JSON.parse(localStorage[key]);
    localStorage[key] = JSON.stringify({ ...stored, failure });
  });
  await page.reload();
  await expect(
    heading(page, 'We could only confirm the first 100 of 214 songs'),
  ).toBeVisible();
  await page.mouse.wheel(0, 400);
  await expect(button(page, 'Save playlist')).toBeInViewport({ ratio: 1 });
});
