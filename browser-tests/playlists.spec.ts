import { expect, type Page, test } from '@playwright/test';
import { checkFaults, sizes, tabTo } from './accessibility.ts';
import { appleUrl, type MockApple, mockApple } from './mockApple.ts';
import { type MockItunes, mockItunes } from './mockItunes.ts';

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Your picks' });
/** What screen readers were last told, apart from the Undo message. */
const announcement = (page: Page) => page.locator('p[role=status]');

test.describe('in the demo', () => {
  let itunes: MockItunes;
  test.beforeEach(async ({ page }) => {
    itunes = await mockItunes(page);
    await page.goto('./');
    await page
      .getByRole('link', { name: 'Your playlists', exact: true })
      .click();
  });

  test('adding a playlist, then the same one again', async ({ page }) => {
    await expect(page).toHaveTitle('Your playlists – Playlister');
    await expect(
      page.getByText('The original playlist won’t change.'),
    ).toBeVisible();
    await button(page, 'Add Quiet Sunday').click();

    await expect(
      heading(page, 'Added 7 songs from “Quiet Sunday”'),
    ).toBeVisible();
    const unusable = page.getByRole('list', {
      name: 'Songs that can’t be used',
    });
    await expect(unusable.getByRole('listitem')).toHaveText([
      'Rainy Window (Home Demo)The Made-Up Band',
    ]);
    await expect(panel(page).getByText('Playlist · 7 songs')).toBeVisible();
    await expect(announcement(page)).toHaveText(
      'Added 7 songs from “Quiet Sunday”. 1 can’t be used because it’s no longer on Apple Music:',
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
    itunes.override = () => 'offline';
    await button(page, 'Add Quiet Sunday').click();
    await expect(page.getByRole('alert')).toContainText(
      '“Quiet Sunday” wasn’t added',
    );
    await expect(page.getByRole('alert')).toContainText(
      'Your picks haven’t changed.',
    );
    itunes.override = undefined;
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
    itunes.override = () => 'offline';
    await page.route('https://itunes.apple.com/lookup**', async (route) => {
      await held;
      await route.fallback();
    });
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

test.describe('on Apple Music', () => {
  test.use({ baseURL: appleUrl });
  const LIBRARY = '/v1/me/library/playlists';
  const TOTAL = 450;
  let apple: MockApple;

  /** Lets the next page of a playlist through. */
  let release: () => void;
  /** Playlists called List 1 to 30. All have the same 450 songs. */
  function library(path: string): object {
    if (!path.includes('/tracks')) {
      return {
        data: Array.from({ length: 30 }, (_, index) => ({
          id: `p.${index + 1}`,
          attributes: { name: `List ${index + 1}` },
        })),
      };
    }
    const offset = Number(/offset=(\d+)/.exec(path)?.[1] ?? 0);
    const end = Math.min(offset + 100, TOTAL);
    return {
      data: Array.from({ length: end - offset }, (_, index) => ({
        id: `i.${offset + index}`,
        type: 'library-songs',
        attributes: {
          name: `Song ${offset + index}`,
          artistName: 'Someone',
          playParams: { id: `i.${offset + index}` },
        },
      })),
      meta: { total: TOTAL },
      ...(end < TOTAL && { next: `${LIBRARY}/p.1/tracks?offset=${end}` }),
    };
  }
  /** Holds each page of songs until `release` is called. */
  async function slowLibrary(path: string): Promise<object> {
    if (path.includes('/tracks')) {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    }
    return library(path);
  }
  async function releaseNext() {
    await expect.poll(() => release !== undefined).toBe(true);
    const next = release;
    release = undefined as unknown as () => void;
    next();
  }

  test.beforeEach(async ({ page }) => {
    release = undefined as unknown as () => void;
    apple = await mockApple(page);
    apple.respond = library;
  });

  test('a long playlist loads in full, showing progress', async ({ page }) => {
    apple.respond = slowLibrary;
    await page.goto('./#playlists');
    await button(page, 'Add List 30').click();
    await expect(heading(page, 'Adding “List 30”')).toBeInViewport();
    await expect(button(page, 'Stop adding List 30')).toBeFocused();
    await expect(button(page, 'Add List 1')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    for (const loaded of [100, 200, 300, 400]) {
      await releaseNext();
      const bar = page.getByRole('progressbar', {
        name: `${loaded} of 450 songs`,
      });
      await expect(bar).toHaveAttribute('value', String(loaded));
    }
    await checkFaults(page);
    await releaseNext();
    await expect(heading(page, 'Added 450 songs from “List 30”')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(panel(page).getByText('Playlist · 450 songs')).toBeVisible();
  });

  test('stopping adds nothing', async ({ page }) => {
    apple.respond = slowLibrary;
    await page.goto('./#playlists');
    await button(page, 'Add List 1').click();
    await releaseNext();
    await expect(page.getByRole('progressbar')).toBeVisible();
    await button(page, 'Stop adding List 1').click();
    await expect(page.getByRole('progressbar')).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(panel(page).getByText('Nothing picked yet.')).toBeVisible();
  });

  test('undoing one playlist while the next is loading', async ({ page }) => {
    await page.goto('./#playlists');
    await button(page, 'Add List 1').click();
    await expect(heading(page, 'Added 450 songs from “List 1”')).toBeVisible();
    apple.respond = slowLibrary;
    await button(page, 'Add List 2').click();
    await releaseNext();
    await expect(page.getByRole('progressbar')).toBeVisible();
    await button(page, 'Undo').click();
    await expect(panel(page).getByText('Nothing picked yet.')).toBeVisible();
    await expect(page.getByRole('progressbar')).toBeVisible();
    await button(page, 'Stop adding List 2').click();
    await expect(page.getByRole('progressbar')).toBeHidden();
  });

  test('signed out while adding, then signing in again', async ({ page }) => {
    await page.goto('./#playlists');
    await expect(button(page, 'Add List 1')).toBeVisible();
    apple.respond = (path) => (path.includes('/tracks') ? 403 : library(path));
    await button(page, 'Add List 1').click();
    await expect(heading(page, 'Please sign in again')).toHaveCount(1);
    apple.respond = library;
    await button(page, 'Sign in to Apple Music').click();
    await expect(heading(page, 'Added 450 songs from “List 1”')).toBeVisible();
  });

  test('no playlists', async ({ page }) => {
    apple.respond = () => ({ data: [] });
    await page.goto('./#playlists');
    await expect(heading(page, 'No playlists yet')).toBeVisible();
    await checkFaults(page);
    await page.getByRole('link', { name: 'Search for music' }).click();
    await expect(page.getByRole('searchbox')).toBeVisible();
  });

  test('an empty playlist', async ({ page }) => {
    apple.respond = (path) =>
      path.includes('/tracks') ? { data: [] } : library(path);
    await page.goto('./#playlists');
    await button(page, 'Add List 2').click();
    await expect(heading(page, 'Nothing to add')).toBeVisible();
    await expect(
      page.getByRole('main').getByText('“List 2” has no songs in it.'),
    ).toBeVisible();
  });

  test('a list that fails to load, then trying again', async ({ page }) => {
    apple.respond = () => 500;
    await page.goto('./#playlists');
    await expect(page.getByRole('alert')).toContainText('Something went wrong');
    await checkFaults(page);
    apple.respond = library;
    await button(page, 'Try again').click();
    await expect(button(page, 'Add List 1')).toBeVisible();
  });

  test('her list is read again on each visit', async ({ page }) => {
    await page.goto('./#playlists');
    await expect(button(page, 'Add List 1')).toBeVisible();
    await page.getByRole('link', { name: 'Search', exact: true }).click();
    apple.respond = () => ({
      data: [{ id: 'p.new', attributes: { name: '27 Dec shuffle' } }],
    });
    await page
      .getByRole('link', { name: 'Your playlists', exact: true })
      .click();
    await expect(button(page, 'Add 27 Dec shuffle')).toBeVisible();
  });
});

test.describe('accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await mockItunes(page);
  });

  for (const [name, viewport] of Object.entries(sizes)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await page.goto('./#playlists');
        await expect(button(page, 'Add Quiet Sunday')).toBeVisible();
        await checkFaults(page);
        await button(page, 'Add Quiet Sunday').click();
        await expect(
          heading(page, 'Added 7 songs from “Quiet Sunday”'),
        ).toBeVisible();
        await checkFaults(page);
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

  test('very long names wrap at 320px', async ({ page }) => {
    const long = 'L'.repeat(60);
    const apple = await mockApple(page);
    apple.respond = (path) => ({
      data: path.includes('/tracks')
        ? [
            {
              id: 'i.1',
              type: 'gone',
              attributes: { name: long, artistName: long },
            },
          ]
        : [{ id: 'p.1', attributes: { name: long } }],
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`${appleUrl}#playlists`);
    await button(page, `Add ${long}`).click();
    await expect(
      page.getByRole('list', { name: 'can’t be used' }),
    ).toBeVisible();
    await checkFaults(page);
  });
});
