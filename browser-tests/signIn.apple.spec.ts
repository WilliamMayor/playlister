import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility, sizes, tabTo } from './accessibility.ts';
import { type MockApple, mockApple } from './mockApple.ts';
import { mockItunes } from './mockItunes.ts';

// This build has a made-up Apple token, and Apple is mocked.

let apple: MockApple;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  await mockItunes(page);
});

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const picks = (page: Page) =>
  page.getByRole('complementary', { name: 'Your picks' });
const signInButton = (page: Page) => button(page, 'Sign in to Apple Music');
/** A message's heading. */
const message = (page: Page, name: string) =>
  page.getByRole('heading', { level: 2, name });

async function signIn(page: Page) {
  await page.goto('./');
  await signInButton(page).click();
  await expect(page).toHaveTitle('Find music – Playlister');
}

async function pickRealAlbum(page: Page) {
  await page.getByRole('searchbox').fill('real');
  await button(page, 'Add all 3 songs on Real Album').click();
  await expect(picks(page).getByText('Whole album · 3 songs')).toBeVisible();
}

test('signs in, stays signed in after a reload, and signs out', async ({
  page,
}) => {
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('region', { name: 'Demo' })).toHaveCount(0);
  await pickRealAlbum(page);

  await page.reload();
  await expect(picks(page).getByText('Whole album · 3 songs')).toBeVisible();
  await expect(page).toHaveURL(/#search\/real$/);

  await button(page, 'Sign out').click();
  await expect(page).toHaveTitle('Welcome – Playlister');
  await expect(page).toHaveURL(/#welcome$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.reload();
  await expect(signInButton(page)).toBeVisible();

  await signInButton(page).click();
  await expect(picks(page).getByText('Whole album · 3 songs')).toBeVisible();
});

test('says so while it checks an earlier sign-in', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('https://js-cdn.music.apple.com/**', async (route) => {
    await held;
    await route.fallback();
  });
  // The page doesn't finish loading until the script does.
  await page.goto('./', { waitUntil: 'commit' });
  await expect(button(page, 'Checking sign-in…')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  release();
  await expect(signInButton(page)).toBeVisible();
});

test('demo and real picks never mix', async ({ page }) => {
  await page.goto('./');
  await button(page, 'Try the demo').click();
  await page.getByRole('searchbox').fill('lanterns');
  await button(page, 'Add all 6 songs on Night Bus').click();
  await expect(picks(page).getByText('Whole album · 6 songs')).toBeVisible();
  await page.reload();
  await button(page, 'Leave demo').click();

  await signInButton(page).click();
  await expect(picks(page).getByText('Nothing picked yet.')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await pickRealAlbum(page);

  await button(page, 'Sign out').click();
  await button(page, 'Try the demo').click();
  await expect(picks(page).getByText('Whole album · 6 songs')).toBeVisible();
  await expect(picks(page).getByText('Real Album')).toHaveCount(0);
});

test('an album still loading when she signs out is not added', async ({
  page,
}) => {
  await signIn(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/albums/900/tracks*', async (route) => {
    await held;
    await route.fallback();
  });
  await page.getByRole('searchbox').fill('real');
  await button(page, 'Add all 3 songs on Real Album').click();
  await expect(button(page, 'Stop adding Real Album')).toBeVisible();
  await button(page, 'Sign out').click();
  await expect(signInButton(page)).toBeVisible();
  release();
  await signInButton(page).click();
  await expect(picks(page).getByText('Nothing picked yet.')).toBeVisible();
  await page.reload();
  await expect(picks(page).getByText('Nothing picked yet.')).toBeVisible();
});

test('an expired sign-in keeps her picks and her place', async ({ page }) => {
  await signIn(page);
  await pickRealAlbum(page);
  apple.catalogStatus = 403;
  await page.getByRole('link', { name: 'Real Album' }).click();
  await expect(message(page, 'Please sign in again')).toBeVisible();
  await expect(picks(page).getByText('Whole album · 3 songs')).toBeVisible();

  apple.catalogStatus = 200;
  apple.signInWindow = 'close';
  await signInButton(page).click();
  await expect(message(page, 'You’re not signed in')).toBeVisible();

  apple.signInWindow = 'accept';
  apple.personalStatus = 401;
  await signInButton(page).click();
  await expect(
    message(page, 'This account has no Apple Music subscription'),
  ).toBeVisible();

  apple.personalStatus = 200;
  await button(page, 'Use a different account').click();
  await expect(button(page, 'All 3 added. Remove')).toBeVisible();
  await expect(picks(page).getByText('Whole album · 3 songs')).toBeVisible();
});

test('a cancelled sign-in is explained, each time', async ({ page }) => {
  apple.signInWindow = 'close';
  await page.goto('./');
  for (const _attempt of [1, 2]) {
    await signInButton(page).click();
    await expect(message(page, 'You’re not signed in')).toBeInViewport();
    await expect(
      page.getByRole('status').filter({ hasText: 'You’re not signed in' }),
    ).toBeAttached();
    await expect(signInButton(page)).toBeFocused();
  }
});

test('if the browser blocks the window, the button still works', async ({
  page,
}) => {
  apple.signInWindow = 'blocked';
  await page.goto('./');
  await signInButton(page).click();
  apple.signInWindow = 'accept';
  await signInButton(page).click();
  await expect(page).toHaveTitle('Find music – Playlister');
});

test('a failed sign-out does not look signed out', async ({ page }) => {
  await signIn(page);
  apple.signOutWorks = false;
  await button(page, 'Sign out').click();
  await expect(page.getByRole('alert')).toContainText(
    'You’re still signed in. Try signing out again.',
  );
  apple.signOutWorks = true;
  await button(page, 'Try again').click();
  await expect(signInButton(page)).toBeVisible();
  await page.reload();
  await expect(signInButton(page)).toBeVisible();
});

test('a failed sign-out is not mentioned on the next screen', async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole('searchbox').fill('real');
  apple.signOutWorks = false;
  await button(page, 'Sign out').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('link', { name: 'Real Album' }).click();
  await expect(page).toHaveTitle('Real Album – Playlister');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a sign-in that fails once she is in the demo leaves her place alone', async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('https://api.music.apple.com/v1/me/**', async (route) => {
    await held;
    await route.fallback();
  });
  apple.personalStatus = 401;
  await page.setViewportSize({ width: 320, height: 400 });
  await page.goto('./');
  const asked = page.waitForRequest('https://api.music.apple.com/v1/me/**');
  await signInButton(page).click();
  await asked;
  await button(page, 'Try the demo').click();
  await page.getByRole('searchbox').fill('lanterns');
  await expect(button(page, 'Add all 6 songs on Night Bus')).toBeVisible();
  await page.evaluate(() => scrollTo(0, 200));

  release();
  // A refused account is signed out again just before the sign-in fails.
  await page.waitForFunction(
    () => localStorage.getItem('mock-musickit-user') === null,
  );
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBe(200);
});

test('no subscription is explained, and another account can be used', async ({
  page,
}) => {
  apple.personalStatus = 401;
  await page.goto('./');
  await signInButton(page).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(
    'This account has no Apple Music subscription',
  );
  await expect(button(page, 'Try the demo')).toHaveCount(2);

  apple.personalStatus = 200;
  await button(page, 'Use a different account').click();
  await expect(page).toHaveTitle('Find music – Playlister');
});

test('an expired developer token is explained', async ({ page }) => {
  await page.clock.setFixedTime('2100-02-01'); // The token ends in 2100.
  await page.goto('./');
  await signInButton(page).click();
  await expect(page.getByRole('alert')).toContainText(
    'This is a problem with the site, not with your account.',
  );
  await button(page, 'Try the demo').click();
  await expect(page.getByRole('region', { name: 'Demo' })).toBeVisible();
});

for (const [name, viewport] of Object.entries(sizes)) {
  test(`in and out by keyboard, on ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./');
    await expect(signInButton(page)).toBeVisible();
    await tabTo(page, signInButton(page));
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle('Find music – Playlister');
    await page.reload();
    // Focus moves here once her sign-in is confirmed.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page).toHaveTitle('Find music – Playlister');
    await tabTo(page, button(page, 'Sign out'), 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle('Welcome – Playlister');
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('./');
      apple.signInWindow = 'close';
      await signInButton(page).click();
      await expect(message(page, 'You’re not signed in')).toBeInViewport();
      await checkAccessibility(page);

      apple.signInWindow = 'accept';
      apple.personalStatus = 401;
      await signInButton(page).click();
      await expect(page.getByRole('alert')).toBeInViewport();
      await checkAccessibility(page);

      apple.personalStatus = 200;
      await button(page, 'Use a different account').click();
      await expect(button(page, 'Sign out')).toBeVisible();
      await checkAccessibility(page);
    });
  }
}
