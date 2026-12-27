import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility } from './accessibility.ts';
import { type MockApple, mockApple, startSignedIn } from './mockApple.ts';

// This build has a made-up Apple token, and Apple is mocked.

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Your picks' });
/** What screen readers were last told, apart from the Undo message. */
const announcement = (page: Page) => page.locator('p[role=status]');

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
  await startSignedIn(page);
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
  await checkAccessibility(page);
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
  await checkAccessibility(page);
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
  await checkAccessibility(page);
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
  await page.getByRole('link', { name: 'Your playlists', exact: true }).click();
  await expect(button(page, 'Add 27 Dec shuffle')).toBeVisible();
});

test('an account with no subscription, then a different one', async ({
  page,
}) => {
  apple.personalStatus = 401;
  await page.goto('./#playlists');
  await expect(
    heading(page, 'This account has no Apple Music subscription'),
  ).toBeVisible();
  await checkAccessibility(page);

  // The first press only signs out, so that the second can open the window.
  await button(page, 'Use a different account').click();
  await expect(button(page, 'Sign in to Apple Music')).toBeFocused();
  await expect(
    announcement(page).filter({ hasText: 'Signed out. Now sign in' }),
  ).toBeAttached();
  apple.personalStatus = 200;
  await button(page, 'Sign in to Apple Music').click();
  await expect(button(page, 'Add List 1')).toBeVisible();
});

test('very long names wrap at 320px', async ({ page }) => {
  const long = 'L'.repeat(60);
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
  await page.goto('./#playlists');
  await button(page, `Add ${long}`).click();
  await expect(page.getByRole('list', { name: 'can’t be used' })).toBeVisible();
  await checkAccessibility(page);
});
