import { existsSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import { mockApple, startSignedIn } from './mockApple.ts';

const link = (page: Page) =>
  page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Report a problem', exact: true });

test.beforeEach(async ({ page }) => {
  await mockApple(page);
});

async function pickAnAlbum(page: Page) {
  await startSignedIn(page);
  // From the app itself, a new hash wouldn't reload the page.
  await page.goto('about:blank');
  await page.goto('./#search/lanterns');
  await page
    .getByRole('button', { name: 'Add all 7 songs on Wildflower Motorway' })
    .click();
}

/** Focuses the link from the keyboard, and checks all of its ring shows. */
async function checkRing(page: Page) {
  await tabTo(page, link(page));
  const problems = await link(page).evaluate((element) => {
    const { outlineStyle, outlineWidth, outlineOffset } =
      getComputedStyle(element);
    const reach =
      Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset);
    const { left, right, top, bottom, height } =
      element.getBoundingClientRect();
    const found: string[] = [];
    if (outlineStyle !== 'solid') found.push('no ring');
    if (height < 44) found.push(`only ${height}px high`);
    if (left < reach || right + reach > innerWidth) found.push('off the side');
    if (top < reach || bottom + reach > innerHeight) found.push('off screen');
    for (const bar of document.querySelectorAll('.top, .tray, .toast')) {
      const { position } = getComputedStyle(bar);
      const other = bar.getBoundingClientRect();
      if (position === 'static' || other.height === 0) continue;
      if (other.top < bottom + reach && other.bottom > top - reach) {
        found.push(`behind ${bar.className}`);
      }
    }
    const words = document.createRange();
    words.selectNodeContents(
      document.getElementById('report-hint') as HTMLElement,
    );
    if (words.getBoundingClientRect().top < bottom + reach) {
      found.push('ring covers the words below');
    }
    return found;
  });
  expect(problems).toEqual([]);
}

test('leads to the form, and says first that it is public', async ({
  page,
}) => {
  await page.goto('./');
  await expect(link(page)).toHaveAttribute(
    'href',
    'https://github.com/WilliamMayor/playlister/issues/new?template=problem.yml',
  );
  // GitHub ignores a template it can't find, and the warning with it.
  expect(existsSync('.github/ISSUE_TEMPLATE/problem.yml')).toBe(true);
  await expect(link(page)).toHaveAttribute('target', '_blank');
  await expect(link(page)).toHaveAccessibleDescription(
    'Opens GitHub in a new tab. You need a GitHub account, and anyone can read what you write.',
  );
  await expect(page.locator('#report-hint')).toBeVisible();
});

test('is on every screen', async ({ page }) => {
  await pickAnAlbum(page);
  const heading = page.getByRole('heading', { level: 1 });
  const check = async (title: string | RegExp) => {
    await expect(page).toHaveTitle(title);
    await expect(heading).toBeVisible();
    await expect(link(page)).toBeVisible();
  };
  await check('Find music – Playlister');
  await page.getByRole('link', { name: 'June & the Lanterns' }).first().click();
  await check('June & the Lanterns – Playlister');
  await page.getByRole('link', { name: 'Wildflower Motorway' }).first().click();
  await check('Wildflower Motorway – Playlister');
  await page.goto('./#playlists');
  await check('Your playlists – Playlister');
  await page.setViewportSize(sizes['a small phone']);
  await page.goto('./#picks');
  await check('Your picks – Playlister');
  await page.goto('./#shuffle');
  await page.getByRole('button', { name: 'Save playlist' }).click();
  await check('Saved – Playlister');
  await page.goto('./#shuffle');
  await check('Shuffle – Playlister');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await check('Welcome – Playlister');
});

for (const [name, viewport] of Object.entries(sizes)) {
  test(`can be reached and seen on ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await checkRing(page);

    // With the picks tray, where there is one, and the message above it.
    await pickAnAlbum(page);
    await expect(page.locator('.toast')).toBeVisible();
    await checkRing(page);
    await checkAccessibility(page);

    await page.goto('./#shuffle');
    await expect(page).toHaveTitle('Shuffle – Playlister');
    await checkRing(page);
  });
}
