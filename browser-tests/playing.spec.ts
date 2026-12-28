import { expect, type Page, test } from '@playwright/test';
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
const inPlayer = (page: Page, name: string) =>
  player(page).getByRole('button', { name, exact: true });
const start = (page: Page) => inPlayer(page, 'Play from the start');
const rows = (page: Page) => page.getByRole('main').locator('ol .play');
const marked = (page: Page) => page.locator('ol .play[aria-current]');

/** 15 songs, on any size of window. */
async function openMix(page: Page) {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Add all 7 songs on Kitchen Disco').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 15 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
}

/** "Kitchen Disco 7" has the ID 207. */
const toId = (title: string) =>
  title.replace('Harbour Lights ', '10').replace('Kitchen Disco ', '20');

async function songIds(page: Page): Promise<string[]> {
  return (await page.locator('ol .name').allTextContents()).map(toId);
}

const isPlaying = (page: Page, id: string | undefined) =>
  expect.poll(() => heard(page)).toBe(`${id} playing`);
const isPausedOn = (page: Page, id: string | undefined) =>
  expect.poll(() => heard(page)).toBe(`${id} paused`);
const isSilent = (page: Page) => expect.poll(() => heard(page)).toBe('');

/** Everything said to a screen reader from now on. */
async function listen(page: Page) {
  await page.evaluate(() => {
    const read = () =>
      [...document.querySelectorAll('[role=status], [role=alert]')].map(
        ({ textContent }) => textContent ?? '',
      );
    const before = read();
    const said: string[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => {
      for (const text of read()) {
        if (text && ![...before, ...said].includes(text)) said.push(text);
      }
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { said: string[] }).said);
}

test('pressing a song plays it, then the others in the order shown', async ({
  page,
}) => {
  await openMix(page);
  expect(await heard(page)).toBe('');
  const ids = await songIds(page);
  const said = await listen(page);

  await rows(page).nth(9).click();
  await isPlaying(page, ids[9]);
  await expect(marked(page)).toHaveCount(1);
  await expect(marked(page)).toHaveAccessibleName(/^Pause 10 ,/);
  await expect(player(page)).toContainText('10 of 15');

  await page.evaluate(() => scrollTo(0, 100));
  for (const id of ids.slice(10)) {
    await finishSong(page);
    await isPlaying(page, id);
  }
  await expect(player(page)).toContainText('15 of 15');
  expect(await page.evaluate(() => scrollY)).toBe(100);
  expect(await said()).toEqual([]);

  await finishSong(page);
  await expect(start(page)).toBeVisible();
  await expect(marked(page)).toHaveCount(0);
  expect(await said()).toEqual(['That’s the end of the mix.']);
});

test('she can play from the start, pause, carry on and skip', async ({
  page,
}) => {
  await openMix(page);
  const ids = await songIds(page);
  await start(page).click();
  await isPlaying(page, ids[0]);
  await expect(inPlayer(page, 'Pause')).toBeFocused();
  await expect(inPlayer(page, 'Previous song')).toBeDisabled();
  await inPlayer(page, 'Pause').click();
  await isPausedOn(page, ids[0]);
  await inPlayer(page, 'Play').click();
  await isPlaying(page, ids[0]);
  await inPlayer(page, 'Next song').click();
  await isPlaying(page, ids[1]);
  await inPlayer(page, 'Previous song').click();
  await isPlaying(page, ids[0]);

  await rows(page).first().click();
  await isPausedOn(page, ids[0]);
  await expect(rows(page).first()).toHaveAccessibleName(/^Play 1 ,/);
  await inPlayer(page, 'Next song').click();
  await expect(player(page)).toContainText('2 of 15');
  await isSilent(page);
  await inPlayer(page, 'Play').click();
  await isPlaying(page, ids[1]);
});

test('Play gets focus when the last song ends on a skip button', async ({
  page,
}) => {
  await openMix(page);
  await rows(page).last().click();
  await inPlayer(page, 'Next song').focus();
  await finishSong(page);
  await expect(start(page)).toBeFocused();
});

test('the song’s name in the player goes to it in the list', async ({
  page,
}) => {
  await openMix(page);
  await rows(page).nth(7).click();
  await expect(player(page)).toContainText('8 of 15');
  await page.evaluate(() => scrollTo(0, 0));
  await player(page)
    .getByRole('button', { name: /^Go to .+ in the list, 8 of 15/ })
    .click();
  await expect(rows(page).nth(7)).toBeFocused();
  await expect(rows(page).nth(7)).toBeInViewport({ ratio: 1 });
});

test('a new order stops the music, and the same order does not', async ({
  page,
}) => {
  await openMix(page);
  const said = await listen(page);
  await rows(page).nth(2).click();
  await expect(marked(page)).toHaveCount(1);
  // None of them are live, so nothing changes.
  await openOptions(page);
  await page.getByRole('checkbox', { name: 'Live recordings' }).check();
  await expect(marked(page)).toHaveCount(1);
  expect(await heard(page)).toContain('playing');

  await button(page, 'Shuffle again').click();
  await isSilent(page);
  await expect(start(page)).toBeVisible();
  await expect(marked(page)).toHaveCount(0);
  await expect(button(page, 'Shuffle again')).toBeFocused();
  await expect.poll(said).toContain('Shuffled again. The music has stopped.');
  const ids = await songIds(page);
  await start(page).click();
  await isPlaying(page, ids[0]);

  await page.getByRole('radio', { name: 'Completely random' }).check();
  await isSilent(page);
  await expect
    .poll(said)
    .toContain('Shuffled again, 15 songs. The music has stopped.');
});

test('leaving pauses the music, and coming back shows the song', async ({
  page,
}) => {
  await openMix(page);
  const ids = await songIds(page);
  await rows(page).nth(3).click();
  await isPlaying(page, ids[3]);
  await page.goto('./#playlists');
  await isPausedOn(page, ids[3]);
  await expect(player(page)).toHaveCount(0);
  await page.goBack();
  await expect(marked(page)).toHaveAccessibleName(/^Play 4 ,/);
  await inPlayer(page, 'Play').click();
  await isPlaying(page, ids[3]);
});

test('music carries on through a save, with the player on Saved', async ({
  page,
}) => {
  await openMix(page);
  const ids = await songIds(page);
  await rows(page).nth(3).click();
  await isPlaying(page, ids[3]);
  const release = await holdSave(page);
  await button(page, 'Save playlist').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await inPlayer(page, 'Next song').click();
  await isPlaying(page, ids[4]);
  release();
  await expect(heading(page)).toContainText('is saved');
  await isPlaying(page, ids[4]);
  await expect(player(page)).toContainText('5 of 15');
  await expect(player(page).getByRole('button')).toHaveCount(3);
  await inPlayer(page, 'Next song').click();
  await isPlaying(page, ids[5]);
  await inPlayer(page, 'Pause').click();
  await isPausedOn(page, ids[5]);

  await button(page, 'Start a new mix').click();
  await isSilent(page);
  await expect(player(page)).toHaveCount(0);
});

test('a new order from Saved is not mentioned later, when nothing changes', async ({
  page,
}) => {
  await openMix(page);
  await rows(page).nth(3).click();
  await expect(marked(page)).toHaveCount(1);
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  await button(page, 'Shuffle these again').click();
  await expect(start(page)).toBeVisible();
  await isSilent(page);
  const said = await listen(page);
  await openOptions(page);
  await page.getByRole('checkbox', { name: 'Live recordings' }).check();
  await expect
    .poll(said)
    .toEqual([
      'None of these songs are labelled live. The order hasn’t changed.',
    ]);
});

test('focus is not lost when the music ends on Saved', async ({ page }) => {
  await openMix(page);
  await rows(page).last().click();
  await expect(marked(page)).toHaveCount(1);
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  await inPlayer(page, 'Pause').focus();
  await finishSong(page);
  await expect(player(page)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
});

test('signing out stops the music and forgets it', async ({ page }) => {
  await openMix(page);
  await rows(page).nth(3).click();
  await expect(marked(page)).toHaveCount(1);
  const said = await listen(page);
  await button(page, 'Sign out').click();
  await expect(heading(page)).toContainText('Playlists that feel');
  await isSilent(page);
  // She chose to, so nothing asks her to sign in again.
  expect(await said()).toEqual([]);
  await button(page, 'Sign in to Apple Music').first().click();
  await expect(heading(page)).toHaveText('Find music');
  await page.goto('./#shuffle');
  await expect(start(page)).toBeVisible();
  await expect(marked(page)).toHaveCount(0);
});

test('songs that can’t be played are skipped, and she is told', async ({
  page,
}) => {
  await openMix(page);
  const ids = await songIds(page);
  const titles = await page.locator('ol .name').allTextContents();
  apple.playbackErrors = {
    [ids[1] ?? '']: 'CONTENT_UNAVAILABLE',
    [ids[3] ?? '']: 'CONTENT_RESTRICTED',
  };
  const said = await listen(page);
  const height = async () => (await rows(page).nth(1).boundingBox())?.height;
  const before = await height();
  await rows(page).nth(1).click();
  await isPlaying(page, ids[2]);
  const one = `“${titles[1]}” can’t be played, so it was skipped.`;
  await expect(player(page)).toContainText(one);
  await expect.poll(said).toEqual([one]);
  await expect(rows(page).nth(1)).toBeDisabled();
  await expect(rows(page).nth(1)).toHaveAccessibleName(/^Can’t be played 2 ,/);
  await expect(rows(page).nth(1)).toContainText('Can’t be played');
  expect(await height()).toBe(before);

  await finishSong(page);
  await isPlaying(page, ids[4]);
  await expect(player(page)).toContainText(
    '2 songs can’t be played, so they were skipped.',
  );
  await inPlayer(page, 'Dismiss').click();
  await expect(player(page)).not.toContainText('skipped');
  await expect(inPlayer(page, 'Pause')).toBeFocused();
  await inPlayer(page, 'Previous song').click();
  await isPlaying(page, ids[2]);

  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
  expect(apple.created[0]?.songIds).toEqual(ids);
});

test('a lost connection stops at the song, and it can be tried again', async ({
  page,
}) => {
  await openMix(page);
  const ids = await songIds(page);
  await start(page).click();
  await isPlaying(page, ids[0]);
  apple.playbackErrors = { [ids[1] ?? '']: 'NETWORK_ERROR' };
  await inPlayer(page, 'Next song').click();
  const alert = player(page).getByRole('alert');
  await expect(alert).toContainText('The music stopped');
  await expect(alert).toContainText('You seem to be offline.');
  await isSilent(page);
  await expect(inPlayer(page, 'Next song')).toHaveCount(0);
  await expect(inPlayer(page, 'Try again')).toBeFocused();
  await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true');

  apple.playbackErrors = {};
  await inPlayer(page, 'Try again').click();
  await isPlaying(page, ids[1]);
  await expect(alert).toHaveCount(0);
  await expect(inPlayer(page, 'Pause')).toBeFocused();
});

test('an expired sign-in can be renewed in the player', async ({ page }) => {
  await openMix(page);
  const ids = await songIds(page);
  apple.playbackErrors = { [ids[2] ?? '']: 'TOKEN_EXPIRED' };
  await rows(page).nth(2).click();
  await expect(player(page)).toContainText('Please sign in again');
  apple.signInWindow = 'close';
  await inPlayer(page, 'Sign in to Apple Music').click();
  await expect(player(page)).toContainText('You’re not signed in');
  apple.signInWindow = 'accept';
  apple.playbackErrors = {};
  await inPlayer(page, 'Sign in to Apple Music').click();
  await expect(inPlayer(page, 'Play')).toBeFocused();
  expect(await heard(page)).toBe('');
  await inPlayer(page, 'Play').click();
  await isPlaying(page, ids[2]);
});

test('without a subscription she is told, and hears nothing', async ({
  page,
}) => {
  await openMix(page);
  apple.isSubscribed = false;
  await rows(page).nth(2).click();
  await expect(player(page).getByRole('alert')).toContainText(
    'This account has no Apple Music subscription',
  );
  await expect(inPlayer(page, 'Use a different account')).toBeVisible();
  expect(await heard(page)).toBe('');
});

test('if nothing can be played, she can still save', async ({ page }) => {
  await openMix(page);
  for (const id of await songIds(page)) {
    apple.playbackErrors[id] = 'CONTENT_UNAVAILABLE';
  }
  await start(page).click();
  await expect(player(page).getByRole('alert')).toContainText(
    'None of these songs can be played here',
  );
  await button(page, 'Save playlist').click();
  await expect(heading(page)).toContainText('is saved');
});

test('the list is one Tab stop, with arrows between songs', async ({
  page,
}) => {
  await openMix(page);
  const ids = await songIds(page);
  await tabTo(page, rows(page).first());
  await page.keyboard.press('ArrowUp');
  await expect(rows(page).first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(2)).toBeFocused();
  await page.keyboard.press('Enter');
  await isPlaying(page, ids[2]);
  await finishSong(page);
  await isPlaying(page, ids[3]);
  // Focus stays where she is, though the music has moved on.
  await expect(rows(page).nth(2)).toBeFocused();
  await page.keyboard.press('End');
  await expect(rows(page).last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(rows(page).last()).not.toBeFocused();
  await expect(page.locator('ol :focus')).toHaveCount(0);
  await page.keyboard.press('Shift+Tab');
  await expect(rows(page).last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(rows(page).first()).toBeFocused();
});

test('says once that a song she asked for is slow', async ({ page }) => {
  await openMix(page);
  const ids = await songIds(page);
  const title = await page.locator('ol .name').nth(1).textContent();
  apple.playbackErrors = { [ids[1] ?? '']: 'hold' };
  const said = await listen(page);
  await rows(page).nth(1).click();
  await expect(player(page)).toContainText('Loading…');
  await expect.poll(said).toEqual([`Loading ${title}…`]);
  await inPlayer(page, 'Pause').click();
  await expect(marked(page)).toHaveAccessibleName(/^Play 2 ,/);
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15',
  });

  test('it says that music may stop when the phone is locked', async ({
    page,
  }) => {
    await openMix(page);
    await expect(
      page.getByText('music may stop when it’s locked or you switch app'),
    ).toBeVisible();
  });
});

test('other devices are not warned about locking', async ({ page }) => {
  await openMix(page);
  await expect(page.getByText('music may stop')).toHaveCount(0);
});

test.describe('accessibility', () => {
  const windows = {
    ...sizes,
    'a wide, short window': { width: 1280, height: 400 },
  };
  for (const [name, viewport] of Object.entries(windows)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no faults in any state on ${name}, ${colorScheme}`, async ({
        page,
      }) => {
        test.setTimeout(60_000);
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        apple.edit = ({ id }) =>
          id.startsWith('10') ? { name: `${id} ${'Long'.repeat(20)}` } : {};
        await openMix(page);
        const ids = (await page.locator('ol .name').allTextContents()).map(
          (title) => toId(title).slice(0, 3),
        );
        const shoot = (state: string) =>
          page.screenshot({
            path: `test-results/playing/${name.replaceAll(/\W+/g, '-')}-${colorScheme}-${state}.png`,
          });
        await checkAccessibility(page);
        await shoot('ready');
        apple.playbackErrors = {
          [ids[2] ?? '']: 'CONTENT_UNAVAILABLE',
          [ids[4] ?? '']: 'hold',
          [ids[6] ?? '']: 'NETWORK_ERROR',
          [ids[7] ?? '']: 'TOKEN_EXPIRED',
        };
        await rows(page).nth(2).click();
        await isPlaying(page, ids[3]);
        await checkAccessibility(page);
        await shoot('skipped');
        await rows(page).nth(3).click();
        await expect(inPlayer(page, 'Play')).toBeVisible();
        await checkAccessibility(page);
        await shoot('paused');
        await rows(page).nth(4).click();
        await expect(player(page)).toContainText('Loading…');
        await checkAccessibility(page);
        await shoot('loading');
        await rows(page).nth(6).click();
        await expect(player(page)).toContainText('The music stopped');
        await checkAccessibility(page);
        await shoot('stopped');
        await rows(page).nth(7).click();
        await expect(player(page)).toContainText('Please sign in again');
        await checkAccessibility(page);
        await shoot('signed-out');
      });
    }

    test(`nothing focused is hidden on ${name}, and the player stays in reach`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(viewport);
      await openMix(page);
      const ids = await songIds(page);
      apple.playbackErrors = { [ids[0] ?? '']: 'CONTENT_UNAVAILABLE' };
      await start(page).click();
      await expect(player(page)).toContainText('was skipped');
      for (const hasNote of [true, false]) {
        if (!hasNote) await inPlayer(page, 'Dismiss').click();
        await heading(page).focus();
        await tabTo(page, page.locator('ol .play[tabindex="0"]'));
        await page.keyboard.press('Home');
        for (let index = 0; index < 15; index++) {
          const row = rows(page).nth(index);
          await expect(row).toBeFocused();
          const isCovered = await row.evaluate((element) => {
            const { left, top, bottom } = element.getBoundingClientRect();
            return [top + 3, bottom - 3].some(
              (y) => !element.contains(document.elementFromPoint(left + 40, y)),
            );
          });
          expect(isCovered).toBe(false);
          await expect(inPlayer(page, 'Pause')).toBeInViewport({ ratio: 1 });
          await expect(inPlayer(page, 'Next song')).toBeInViewport({
            ratio: 1,
          });
          await page.keyboard.press('ArrowDown');
        }
      }
      await tabTo(page, button(page, 'Save playlist'), 'Shift+Tab');
    });
  }

  test('states can be told apart in forced colours', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openMix(page);
    await rows(page).nth(1).click();
    await expect(marked(page)).toHaveCount(1);
    await page.screenshot({ path: 'test-results/playing/forced-colours.png' });
    const edge = (index: number) =>
      rows(page)
        .nth(index)
        .evaluate((row) => getComputedStyle(row).borderInlineStartColor);
    expect(await edge(1)).not.toBe(await edge(0));
  });
});
