import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes } from './accessibility.ts';
import { mockApple, startSignedIn } from './mockApple.ts';
import { openOptions } from './shuffleOptions.ts';

test.beforeEach(async ({ page }) => {
  await mockApple(page);
});

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const signInButton = (page: Page) =>
  page.getByRole('button', { name: 'Sign in to Apple Music', exact: true });

/** Fills the browser's storage once, so that a reload keeps later changes. */
async function startWith(page: Page, stored: Record<string, unknown>) {
  await page.addInitScript((items) => {
    if (sessionStorage.getItem('filled')) return;
    sessionStorage.setItem('filled', 'yes');
    for (const [key, value] of Object.entries(items)) {
      localStorage.setItem(key, JSON.stringify(value));
    }
  }, stored);
}

/** Every error the page doesn't handle. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const song = (number: number) => ({
  id: `90${number}`,
  title: `Real Song ${number}`,
  artist: 'The Subscribers',
  albumTitle: 'Real Album',
  discNumber: 1,
  trackNumber: number,
  albumId: '900',
});

test('says what the app does and who it is for, and offers only signing in', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Welcome – Playlister');
  await expect(page.getByText('Playlister mixes them')).toBeVisible();
  await expect(
    page.getByText('For Apple Music subscribers only.'),
  ).toBeVisible();
  await expect(page.getByText('not affiliated with')).toBeVisible();
  await expect(signInButton(page)).toBeVisible();
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(1);
  await expect(page.getByText(/demo/i)).toHaveCount(0);
});

// Earlier versions had a demo, which was remembered here.
const leftInDemo = {
  'playlister:in-demo': true,
  'playlister:picks:demo': {
    version: 1,
    items: [{ song: { ...song(1), id: '1440820267' } }],
    albums: [],
  },
};

test('a browser last left in the demo opens on Welcome', async ({ page }) => {
  const errors = collectErrors(page);
  await startWith(page, leftInDemo);
  await page.goto('./#shuffle');
  await expect(signInButton(page)).toBeVisible();
  await expect(page).toHaveTitle('Welcome – Playlister');
  await signInButton(page).click();
  await expect(page).toHaveTitle('Find music – Playlister');
  await expect(page.getByText('Nothing picked yet.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a browser last left in the demo opens the app if she is signed in', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await startWith(page, leftInDemo);
  await startSignedIn(page);
  await page.goto('./');
  await expect(page).toHaveTitle('Find music – Playlister');
  await expect(page.getByText('Nothing picked yet.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('what the version with a demo stored for her is still there', async ({
  page,
}) => {
  // Copied from that version, after it saved a mix.
  const order = [song(2), song(1), song(3)];
  await startWith(page, {
    'playlister:picks:apple': {
      version: 1,
      items: [1, 2, 3].map((number) => ({ song: song(number) })),
      albums: [
        ['900', { title: 'Real Album', songIds: ['901', '902', '903'] }],
      ],
    },
    'playlister:leave-out:apple': { live: false, covers: true },
    'playlister:mix:apple': {
      version: 1,
      usedNames: ['For the car'],
      name: 'For the car 2',
      isNameTyped: true,
      missing: [],
      mix: {
        songs: order,
        albums: [[1, 0, 2]],
        duplicates: [],
        live: [],
        covers: [],
        leaveOut: { live: false, covers: true },
        from: ['901', '902', '903'],
      },
      lastSave: {
        name: 'For the car',
        songs: order,
        albums: [[1, 0, 2]],
        simulated: false,
      },
    },
  });
  await startSignedIn(page);

  await page.goto('./#saved');
  await expect(heading(page)).toHaveText('“For the car” is saved');

  await page.goto('./#shuffle');
  await expect(heading(page)).toHaveText('Here’s your mix');
  await expect(page.getByRole('main').locator('ol .name')).toHaveText([
    'Real Song 2',
    'Real Song 1',
    'Real Song 3',
  ]);
  await expect(
    page.getByRole('textbox', { name: 'Playlist name' }),
  ).toHaveValue('For the car 2');
  await openOptions(page);
  await expect(
    page.getByRole('checkbox', { name: 'Covers', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Live recordings' }),
  ).not.toBeChecked();

  await expect(
    page.getByRole('radio', { name: 'Spread out', exact: true }),
  ).toBeChecked();

  await page.goto('./#search');
  await expect(page.getByText('Whole album · 3 songs')).toBeVisible();
});

for (const [name, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('./');
      await expect(signInButton(page)).toBeVisible();
      await checkAccessibility(page);
    });
  }
}
