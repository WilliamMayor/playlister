import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import {
  type MockItunes,
  manyAlbums,
  mockItunes,
  usualReply,
} from './mockItunes.ts';

const phone = { width: 390, height: 844 };
let itunes: MockItunes;

test.beforeEach(async ({ page }) => {
  itunes = await mockItunes(page);
});

const box = (page: Page) =>
  page.getByRole('searchbox', { name: 'Search artists, albums and songs' });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
/** The panel of picks beside the search. */
const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Your picks' });
const toast = (page: Page) => page.locator('.toast');

async function search(page: Page, words = 'lanterns') {
  await box(page).fill(words);
  await box(page).press('Enter');
}

/** Returns what each live region has said since, each time it changed. */
async function recordAnnouncements(page: Page) {
  const log = await page.evaluateHandle(() => {
    const said: string[] = [];
    for (const region of document.querySelectorAll('[role=status]')) {
      new MutationObserver(() => said.push(region.textContent ?? '')).observe(
        region,
        { childList: true, characterData: true, subtree: true },
      );
    }
    return said;
  });
  return () => log.jsonValue();
}

async function openWithResults(page: Page) {
  await page.goto('./');
  await search(page);
  await expect(page.getByRole('heading', { name: 'Albums' })).toBeVisible();
}

test.describe('searching and picking', () => {
  test('from a search to an artist, an album and picks', async ({ page }) => {
    await openWithResults(page);
    await expect(page).toHaveTitle('Find music – Playlister');
    await expect(page).toHaveURL(/#search\/lanterns$/);

    await page.getByRole('link', { name: 'June & the Lanterns' }).click();
    const artist = page.getByRole('heading', { level: 1 });
    await expect(artist).toHaveText('June & the Lanterns');
    await expect(artist).toBeFocused();
    await expect(
      page.getByRole('main').getByText('2 albums, newest first'),
    ).toBeVisible();

    await button(
      page,
      'Add all 3 songs on The Best of June & the Lanterns',
    ).click();
    await expect(toast(page)).toContainText(
      'Added “The Best of June & the Lanterns”',
    );
    await expect(
      button(page, 'Remove all 3 songs on The Best of June & the Lanterns'),
    ).toBeFocused();

    await page.getByRole('link', { name: 'Wildflower Motorway' }).click();
    await expect(
      page.getByRole('main').getByText('2019 · 7 songs'),
    ).toBeVisible();
    await button(page, 'Add Wildflower Motorway 2').click();
    await expect(button(page, 'Add the other 6 songs')).toBeVisible();
    await expect(
      panel(page).getByText('4 songs', { exact: true }),
    ).toBeVisible();
    await expect(
      panel(page).getByText('1 song · June & the Lanterns'),
    ).toBeVisible();

    await button(page, 'Add the other 6 songs').click();
    await expect(button(page, 'All 7 added. Remove')).toBeFocused();
    await expect(panel(page).getByText('Whole album · 7 songs')).toBeVisible();
    await expect(
      panel(page).getByText('10 songs', { exact: true }),
    ).toBeVisible();
  });

  test('songs show as picked everywhere, and are never doubled', async ({
    page,
  }) => {
    await openWithResults(page);
    await button(page, 'Add Harbour Lights 1').click();
    await expect(button(page, 'Remove Harbour Lights 1')).toHaveCount(2);
    await expect(page.getByText('1 of 8 added')).toBeVisible();

    await button(page, 'Add the rest of Harbour Lights').click();
    await expect(
      button(page, 'Remove all 8 songs on Harbour Lights'),
    ).toBeVisible();
    await expect(
      panel(page).getByText('8 songs', { exact: true }),
    ).toBeVisible();
  });

  test('removing a row, an album and everything, and undoing it', async ({
    page,
  }) => {
    await openWithResults(page);
    await button(page, 'Add all 8 songs on Harbour Lights').click();
    await button(page, 'Add all 6 songs on Night Bus').click();
    await expect(
      panel(page).getByText('14 songs', { exact: true }),
    ).toBeVisible();

    await panel(page)
      .getByRole('button', { name: 'Remove Harbour Lights, 8 songs' })
      .click();
    await expect(
      panel(page).getByRole('button', { name: 'Remove Night Bus, 6 songs' }),
    ).toBeFocused();
    await button(page, 'Undo').click();
    await expect(
      panel(page).getByText('14 songs', { exact: true }),
    ).toBeVisible();

    await button(page, 'Remove all 6 songs on Night Bus').click();
    await expect(
      panel(page).getByText('8 songs', { exact: true }),
    ).toBeVisible();

    await button(page, 'Clear all').click();
    await expect(toast(page)).toContainText('Cleared 8 songs');
    await expect(panel(page).getByText('Nothing picked yet.')).toBeVisible();
    await expect(
      panel(page).getByRole('heading', { name: 'Your picks' }),
    ).toBeFocused();
    await button(page, 'Undo').click();
    await expect(
      panel(page).getByText('8 songs', { exact: true }),
    ).toBeVisible();
  });

  test('picks survive a reload, and the search is repeated', async ({
    page,
  }) => {
    await openWithResults(page);
    await button(page, 'Add all 8 songs on Harbour Lights').click();
    await expect(panel(page).getByText('Whole album · 8 songs')).toBeVisible();
    await page.reload();
    await expect(panel(page).getByText('Whole album · 8 songs')).toBeVisible();
    await expect(box(page)).toHaveValue('lanterns');
    await expect(
      button(page, 'Remove all 8 songs on Harbour Lights'),
    ).toBeVisible();
  });

  test('damaged stored picks are ignored', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('playlister:picks:demo', '{"version":1,"items":[{'),
    );
    await openWithResults(page);
    await expect(panel(page).getByText('Nothing picked yet.')).toBeVisible();
    await button(page, 'Add Harbour Lights 1').click();
    await expect(
      panel(page).getByText('1 song', { exact: true }),
    ).toBeVisible();
  });

  test('works when the browser blocks storage', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      }),
    );
    await openWithResults(page);
    await button(page, 'Add Harbour Lights 1').click();
    await expect(
      panel(page).getByText('1 song', { exact: true }),
    ).toBeVisible();
  });

  test('picks made in another tab appear here', async ({ page, context }) => {
    await openWithResults(page);
    const other = await context.newPage();
    await mockItunes(other);
    await openWithResults(other);
    await button(other, 'Add Harbour Lights 1').click();
    await expect(
      panel(page).getByText('1 song', { exact: true }),
    ).toBeVisible();
  });
});

test.describe('getting about', () => {
  test('Back returns to the same search and place', async ({ page }) => {
    await openWithResults(page);
    await page
      .getByRole('link', { name: 'Night Bus' })
      .scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollTo(0, 250));
    await page.getByRole('link', { name: 'Night Bus' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Night Bus',
    );
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await page.goBack();
    await expect(box(page)).toHaveValue('lanterns');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(250);
    expect(itunes.searches).toEqual(['lanterns']);
  });

  test('Back returns to the same place among an artist’s albums', async ({
    page,
  }) => {
    await openWithResults(page);
    itunes.override = (url) =>
      url.searchParams.get('entity') === 'album' && url.pathname === '/lookup'
        ? manyAlbums()
        : undefined;
    await page.getByRole('link', { name: 'June & the Lanterns' }).click();
    const album = page.getByRole('link', { name: 'Album 10', exact: true });
    await album.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(500);
    await album.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Album 10',
    );
    await page.goBack();
    await expect(album).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  test('Back returns to the same place on an album', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openWithResults(page);
    await page
      .getByRole('link', { name: 'Harbour Lights', exact: true })
      .click();
    await button(page, 'Add Harbour Lights 8').click();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(100);
    await page.getByRole('link', { name: 'Review picks' }).click();
    await expect(page).toHaveTitle('Your picks – Playlister');
    await page.goBack();
    await expect(button(page, 'Remove Harbour Lights 8')).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  test('typing does not fill the history', async ({ page }) => {
    await page.goto('./');
    const before = await page.evaluate(() => history.length);
    await search(page, 'night');
    await search(page, 'lanterns');
    await expect(page).toHaveURL(/#search\/lanterns$/);
    expect(await page.evaluate(() => history.length)).toBe(before);
  });

  test('the artist on an album searches for them', async ({ page }) => {
    await openWithResults(page);
    await page.getByRole('link', { name: 'Night Bus' }).click();
    await page.getByRole('link', { name: 'Oslo Parade' }).click();
    await expect(box(page)).toHaveValue('Oslo Parade');
    await expect(page).toHaveURL(/#search\/Oslo%20Parade$/);
  });

  test('reloading an album goes to search', async ({ page }) => {
    await page.goto('./#album/3');
    await expect(box(page)).toBeVisible();
    await expect(page).toHaveURL(/#search$/);
  });

  test('on a phone, picks have a tray and their own screen', async ({
    page,
  }) => {
    await page.setViewportSize(phone);
    await openWithResults(page);
    await expect(panel(page)).toBeHidden();
    await button(page, 'Add Harbour Lights 1').click();
    const tray = page.getByRole('region', { name: 'Your picks' });
    await expect(tray).toContainText('1 song picked');
    await tray.getByRole('link', { name: 'Review picks' }).click();

    await expect(page).toHaveTitle('Your picks – Playlister');
    await expect(toast(page)).toBeHidden();
    const shuffle = button(page, 'Shuffle 1 song');
    await expect(shuffle).toHaveAttribute('aria-disabled', 'true');
    await expect(shuffle).toHaveAccessibleDescription(
      'Add at least one more song to shuffle.',
    );
    await shuffle.click({ force: true });
    await expect(page).toHaveURL(/#picks$/);

    await button(page, 'Remove Harbour Lights 1').click();
    await expect(page.getByText('Nothing picked yet.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });
});

test.describe('when things go wrong', () => {
  test('a slow old search never replaces a newer one', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    itunes.override = (url) =>
      url.searchParams.get('term') === 'old'
        ? held.then(() => usualReply(url))
        : undefined;
    await page.goto('./');
    await search(page, 'old');
    await expect.poll(() => itunes.searches).toEqual(['old']);
    await search(page, 'new');
    await expect(button(page, 'Add Harbour Lights 1 (new)')).toBeVisible();
    release();
    await page.waitForTimeout(200);
    await expect(button(page, 'Add Harbour Lights 1 (new)')).toBeVisible();
  });

  test('searching, then nothing found', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    itunes.override = (url) => held.then(() => usualReply(url));
    await page.goto('./');
    await search(page, 'lantrens');
    await expect(page.getByRole('main').getByText('Searching…')).toBeVisible();
    release();
    await expect(
      page.getByRole('heading', { name: 'Nothing found for “lantrens”' }),
    ).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Nothing' }),
    ).toHaveText('Nothing found for “lantrens”');
  });

  test('offline, then trying again', async ({ page }) => {
    itunes.override = () => 'offline';
    await page.goto('./');
    await search(page);
    await expect(page.getByRole('alert')).toContainText(
      'Search again when you’re back online.',
    );
    itunes.override = undefined;
    await button(page, 'Try again').click();
    await expect(page.getByRole('heading', { name: 'Albums' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('refused searches retry, then stop', async ({ page }) => {
    await page.clock.install();
    await openWithResults(page);
    itunes.override = () => 'refused';
    await search(page, 'night');
    await page.clock.runFor(1000);
    const slow = page.getByRole('heading', { name: 'Apple is asking us' });
    await expect(slow).toBeVisible();
    await expect(page.getByText('in about 30 seconds')).toHaveCount(2); // Also announced.
    await expect(
      page.getByRole('heading', { name: 'Results for “lanterns”' }),
    ).toBeVisible();
    for (const [seconds, next] of [
      [31, 'in about 2 minutes'],
      [121, 'in about 5 minutes'],
    ] as const) {
      await page.clock.runFor(seconds * 1000);
      await expect(page.getByRole('main').getByText(next)).toBeVisible();
    }
    await page.clock.runFor(301_000);
    await expect(
      page.getByRole('heading', { name: 'Apple still isn’t answering' }),
    ).toBeVisible();
    expect(itunes.searches).toHaveLength(5);

    itunes.override = undefined;
    await button(page, 'Try again').click();
    await page.clock.runFor(1000);
    await expect(button(page, 'Add Harbour Lights 1 (night)')).toBeVisible();
  });

  test('an album that fails to load, or to be added', async ({ page }) => {
    await openWithResults(page);
    itunes.override = () => 'offline';
    await button(page, 'Add all 6 songs on Night Bus').click();
    await expect(
      page.getByText('Not added. You seem to be offline.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Night Bus not added. You seem to be offline.'),
    ).toBeAttached();

    await page.getByRole('link', { name: 'Night Bus' }).click();
    await expect(page.getByRole('alert')).toContainText('You’re offline');
    itunes.override = undefined;
    await button(page, 'Try again').click();
    await expect(button(page, 'Add all 6 songs')).toBeVisible();
  });

  test('an album that fails after she has moved on', async ({ page }) => {
    await openWithResults(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    itunes.override = (url) =>
      url.searchParams.get('id') === '3' ? held.then(() => []) : undefined;
    await button(page, 'Add all 6 songs on Night Bus').click();
    await expect(button(page, 'Stop adding Night Bus')).toBeFocused();
    await page.getByRole('link', { name: 'June & the Lanterns' }).click();
    await expect(page.getByText('2 albums')).toHaveCount(2);
    release();
    await expect(page.getByRole('alert')).toContainText(
      '“Night Bus” wasn’t added',
    );
    itunes.override = undefined;
    await button(page, 'Try again').click();
    await expect(toast(page)).toContainText('Added “Night Bus”');
  });
});

test.describe('accessibility', () => {
  test('the same words are announced again', async ({ page }) => {
    await openWithResults(page);
    const spoken = await recordAnnouncements(page);
    const times = async (words: string) =>
      (await spoken()).filter((text) => text === words).length;

    for (const count of [1, 2]) {
      await button(page, 'Add all 6 songs on Night Bus').click();
      await button(page, 'Remove all 6 songs on Night Bus').click();
      expect(await times('Adding Night Bus…')).toBe(count);
    }

    itunes.override = () => 'offline';
    await page.getByRole('link', { name: 'Kitchen Disco' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await button(page, 'Try again').click();
    await expect.poll(() => times('Loading songs…')).toBe(2);
  });

  test('adding two songs with one title is announced twice', async ({
    page,
  }) => {
    itunes.override = (url) =>
      url.searchParams.get('entity') === 'song' && url.pathname === '/search'
        ? usualReply(url).map((song) => ({ ...song, trackName: 'Intro' }))
        : undefined;
    await openWithResults(page);
    await button(page, 'Add Intro').first().click();
    await expect(toast(page)).toContainText('Added “Intro”');
    const spoken = await recordAnnouncements(page);
    await button(page, 'Add Intro').first().click();
    await expect
      .poll(spoken)
      .toEqual([expect.stringContaining('Added “Intro”')]);
  });

  test('very long names wrap at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const long = 'L'.repeat(60);
    itunes.override = (url) =>
      usualReply(url).map((item) => ({
        ...item,
        artistName: long,
        collectionName: long,
      }));
    await openWithResults(page);
    await check(page);
    await page.getByRole('link', { name: long, exact: true }).nth(1).click();
    await expect(button(page, 'Add all 8 songs')).toBeVisible();
    await check(page);

    itunes.override = () => [];
    await page.getByRole('link', { name: 'search for this artist' }).click();
    await search(page, `lantrens${long}`);
    await expect(page.getByRole('heading', { name: 'Nothing' })).toBeVisible();
    await check(page);
  });

  const sizes = {
    'a small phone': { width: 320, height: 568 },
    // A 1280px window at 200% zoom.
    '200% zoom': { width: 640, height: 400 },
    desktop: { width: 1280, height: 800 },
  };
  for (const [name, viewport] of Object.entries(sizes)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no faults on ${name}, ${colorScheme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await page.goto('./');
        await check(page);

        await openWithResults(page);
        await button(page, 'Add all 6 songs on Night Bus').click();
        await expect(toast(page)).toBeVisible();
        await check(page);

        itunes.override = () => 'offline';
        await button(page, 'Add all 8 songs on Harbour Lights').click();
        await expect(page.locator('.err')).toBeVisible();
        await page.getByRole('link', { name: 'June & the Lanterns' }).click();
        await expect(page.getByRole('alert')).toBeVisible();
        await check(page);

        itunes.override = undefined;
        await button(page, 'Try again').click();
        await page.getByRole('link', { name: 'Wildflower Motorway' }).click();
        await expect(button(page, 'Add all 7 songs')).toBeVisible();
        await check(page);

        await page.goto('./#picks');
        await expect(
          page.getByRole('heading', { name: 'Your picks' }),
        ).toBeVisible();
        await check(page);
      });
    }
  }

  async function check(page: Page) {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }

  for (const [name, viewport] of Object.entries(sizes)) {
    test(`by keyboard alone, with focus always in view, on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openWithResults(page);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Albums' })).toBeVisible();

      await page.keyboard.press('Tab');
      await expect(button(page, 'Skip to content')).toBeFocused();
      const add = button(page, 'Add all 6 songs on Night Bus');
      await tabTo(page, add);
      await page.keyboard.press('Enter');
      await expect(toast(page)).toContainText('Added “Night Bus”');
      await expect(
        button(page, 'Remove all 6 songs on Night Bus'),
      ).toBeFocused();
      await tabTo(page, button(page, 'Undo'));
      await page.keyboard.press('Enter');
      await expect(toast(page)).toContainText('Put back');
      await expect(add).toBeVisible();
    });
  }

  /** Tabs until `target` has focus, checking nothing covers any stop. */
  async function tabTo(page: Page, target: ReturnType<typeof button>) {
    for (let presses = 0; presses < 80; presses++) {
      await page.keyboard.press('Tab');
      const covered = await page.evaluate(() => {
        const focused = document.activeElement;
        if (!focused || focused === document.body) return 'nothing focused';
        const { left, top, width, height } = focused.getBoundingClientRect();
        const hit = document.elementFromPoint(
          left + width / 2,
          top + height / 2,
        );
        return hit && (focused.contains(hit) || hit.contains(focused))
          ? ''
          : focused.outerHTML.slice(0, 200);
      });
      expect(covered).toBe('');
      const isThere = await target.evaluate(
        (element) => element === document.activeElement,
      );
      if (isThere) return;
    }
    throw new Error('Never reached it by pressing Tab.');
  }
});
