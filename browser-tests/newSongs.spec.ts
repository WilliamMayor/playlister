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
/** The requests made to find new songs, which all ask by ID. */
let lookUps: number;

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  lookUps = 0;
  apple.override = (url) => {
    if (isLookUp(url)) lookUps++;
    return undefined;
  };
  await startSignedIn(page);
});

const isLookUp = (url: URL) => url.searchParams.has('ids');
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const player = (page: Page) => page.getByRole('region', { name: 'Player' });
const choice = (page: Page) =>
  page.getByRole('checkbox', { name: 'Add new songs' });
const rows = (page: Page) => page.locator('ol .row--song');
const songs = (page: Page) => page.locator('ol .play');
const newRows = (page: Page) =>
  rows(page).filter({ has: page.locator('.badge') });
const titles = (page: Page) => page.locator('ol .name').allTextContents();
const ids = (page: Page) =>
  songs(page).evaluateAll((all) =>
    all.map(({ id }) => id.replace('song-', '')),
  );
const isNew = (id: string) => id.startsWith('50');
const hers = async (page: Page) => (await ids(page)).filter((id) => !isNew(id));
const spoken = (page: Page) => page.locator('p[role="status"]');
const trayLine = (page: Page) => page.locator('.tray__line');
const problem = (page: Page) =>
  page.locator('.note', { hasText: 'New songs weren’t added' });

/** Holds back the first reply about new songs until the function is called. */
function holdSearch() {
  let release = () => {};
  const held = new Promise<undefined>((resolve) => {
    release = () => resolve(undefined);
  });
  apple.override = (url) => (isLookUp(url) ? held : undefined);
  return () => release();
}

async function openMix(page: Page) {
  await page.goto('./#search/lanterns');
  await button(page, 'Add all 8 songs on Harbour Lights').click();
  await button(page, 'Add all 7 songs on Kitchen Disco').click();
  await page.goto('./#picks');
  await button(page, 'Shuffle 15 songs').click();
  await expect(heading(page)).toHaveText('Here’s your mix');
}

async function addNew(page: Page) {
  await choice(page).check();
  await expect(newRows(page)).toHaveCount(7);
}

/** How many of hers come before each new song, since the last. */
function gaps(order: readonly string[]) {
  const found: number[] = [];
  let gap = 0;
  for (const id of order) {
    if (isNew(id)) {
      found.push(gap);
      gap = 0;
    } else gap++;
  }
  return found;
}

test('new songs go in among hers, are marked, and are saved as shown', async ({
  page,
}) => {
  await openMix(page);
  const before = await ids(page);
  await expect(choice(page)).not.toBeChecked();
  expect(lookUps).toBe(0);

  await addNew(page);
  await expect(choice(page)).toHaveAccessibleDescription(/ 7 added\.$/);
  await expect(choice(page)).toBeFocused();
  await expect(spoken(page)).toHaveText(
    '7 new songs added. Your own songs are in the same order.',
  );
  const order = await ids(page);
  expect(await hers(page)).toEqual(before);
  expect(gaps(order)).toHaveLength(7);
  expect(Math.min(...gaps(order))).toBeGreaterThanOrEqual(2);
  await expect(page.getByText(/^22 songs/)).toContainText('7 are new.');
  await expect(page.locator('main .strip__new')).toHaveCount(7);

  // A good match each time, and each by someone else.
  const artists = await newRows(page).locator('.sub').allTextContents();
  expect(new Set(artists).size).toBe(7);
  expect(artists.join()).not.toContain('Everywhere Famous');
  const first = order.findIndex(isNew);
  const title = (await titles(page))[first] ?? '';
  const artist = title.replace(/ Song.*/, '');
  await expect(songs(page).nth(first)).toHaveAccessibleName(
    `Play ${first + 1} , ${title} , New , ${artist} · Introducing ${artist}`,
  );
  await expect(
    rows(page).nth(first).getByRole('checkbox'),
  ).toHaveAccessibleName(`Include ${title}, ${artist}, new`);

  await rows(page).nth(first).getByRole('checkbox').uncheck();
  await expect(page.getByText(/^21 songs/)).toContainText(
    '6 are new. 1 more is turned off, so it won’t be saved.',
  );
  await expect(choice(page)).toHaveAccessibleDescription(/ 7 added\.$/);
  await button(page, 'Save playlist').click();
  const saved = order.toSpliced(first, 1);
  await expect(page.getByText('21 songs on Apple Music')).toContainText(
    '6 are new.',
  );
  expect(apple.created.map(({ songIds }) => songIds)).toEqual([saved]);
  await page.getByText('See the 6 new songs').click();
  const listed = page.locator('main details li');
  await expect(listed).toHaveCount(6);
  await expect(listed.first()).toHaveText(
    new RegExp(`^${saved.findIndex(isNew) + 1}\\. .+ Song \\d.*, `),
  );
  await expect(page.locator('main .strip__new')).toHaveCount(6);
  await checkAccessibility(page);
});

test('unticking takes them out, and ticking puts the same ones back', async ({
  page,
}) => {
  await openMix(page);
  const before = await ids(page);
  await addNew(page);
  await newRows(page).nth(1).getByRole('checkbox').uncheck();
  const withNew = await ids(page);
  const asked = lookUps;

  await choice(page).uncheck();
  expect(await ids(page)).toEqual(before);
  await expect(spoken(page)).toHaveText(
    'New songs taken out. Your own songs are in the same order.',
  );
  await choice(page).check();
  expect(await ids(page)).toEqual(withNew);
  await expect(page.locator('ol .row--out')).toHaveCount(1);

  await page.reload();
  await expect(choice(page)).toBeChecked();
  expect(await ids(page)).toEqual(withNew);
  await expect(page.locator('ol .row--out .badge')).toHaveCount(1);
  await page.goto('./#picks');
  await expect(
    page.getByText('15 songs', { exact: true }).first(),
  ).toBeVisible();
  await page.goBack();
  expect(await ids(page)).toEqual(withNew);
  expect(lookUps).toBe(asked);
});

test('Shuffle again keeps those left on, and replaces the others', async ({
  page,
}) => {
  await openMix(page);
  await addNew(page);
  // Apple has eight good matches for these picks, so just one more.
  const before = (await ids(page)).filter(isNew);
  await newRows(page).nth(3).getByRole('checkbox').uncheck();
  await button(page, 'Shuffle again').click();
  await expect(page.locator('ol .row--out')).toHaveCount(0);
  await expect(newRows(page)).toHaveCount(7);
  const after = (await ids(page)).filter(isNew);
  expect(after).toEqual(expect.arrayContaining(before.toSpliced(3, 1)));
  expect(after).not.toContain(before[3]);

  await newRows(page).nth(0).getByRole('checkbox').uncheck();
  await button(page, 'Shuffle again').click();
  await expect(newRows(page)).toHaveCount(6);
  await expect(spoken(page)).toHaveText(
    'No more good matches, so none were added.',
  );
  const last = (await ids(page)).filter(isNew);
  expect(last).not.toContain(before[3]);
  expect(last).not.toContain(after[0]);
  await expect(choice(page)).toHaveAccessibleDescription(/ 6 added\.$/);
});

test('while it looks, she is told, and can save without them', async ({
  page,
}) => {
  await openMix(page);
  const before = await ids(page);
  const release = holdSearch();
  await choice(page).check();
  await expect(choice(page)).toHaveAccessibleDescription(/Finding new songs…$/);
  await expect(spoken(page)).toHaveText('Finding new songs…');
  await expect(trayLine(page)).toHaveText('New songs aren’t in the mix yet.');
  await checkAccessibility(page);
  await rows(page).nth(2).getByRole('checkbox').uncheck();
  await button(page, 'Save playlist').click();
  await expect(page.getByText(/^14 songs on Apple Music/)).not.toContainText(
    'new',
  );
  release();
  expect(apple.created[0]?.songIds).toEqual(before.toSpliced(2, 1));
  await expect(heading(page)).toContainText('is saved');
});

test('a late answer isn’t used once she has unticked it', async ({ page }) => {
  await openMix(page);
  const before = await ids(page);
  const release = holdSearch();
  await choice(page).check();
  await expect(trayLine(page)).toBeVisible();
  await choice(page).uncheck();
  await expect(spoken(page)).toHaveText('Stopped looking for new songs.');
  await expect(trayLine(page)).toHaveCount(0);
  release();
  await page.waitForTimeout(300);
  expect(await ids(page)).toEqual(before);
});

test('finding none is said plainly, and isn’t a problem', async ({ page }) => {
  await openMix(page);
  const before = await ids(page);
  apple.override = (url) => (isLookUp(url) ? { data: [] } : undefined);
  await choice(page).check();
  await expect(choice(page)).toHaveAccessibleDescription(
    /No good matches found, so nothing was added\.$/,
  );
  await expect(spoken(page)).toHaveText(
    'No good matches found, so nothing was added.',
  );
  await expect(trayLine(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await ids(page)).toEqual(before);
});

test('a failure is explained, and she can go to it and try again', async ({
  page,
}) => {
  await page.setViewportSize(sizes['a small phone']);
  await openMix(page);
  const before = await ids(page);
  apple.override = (url) => (isLookUp(url) ? 'offline' : undefined);
  await choice(page).check();
  await expect(problem(page)).toContainText('Your mix hasn’t changed.');
  await expect(problem(page)).toHaveRole('alert');
  expect(await ids(page)).toEqual(before);
  await expect(trayLine(page)).toHaveText('New songs weren’t added. See why');
  await rows(page).last().scrollIntoViewIfNeeded();
  await button(page, 'See why').click();
  const title = problem(page).getByRole('heading');
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport({ ratio: 1 });
  await checkAccessibility(page);

  apple.override = undefined;
  await problem(page).getByRole('button', { name: 'Try again' }).click();
  await expect(choice(page)).toBeFocused();
  await expect(newRows(page)).toHaveCount(7);
  await expect(problem(page)).toHaveCount(0);
  await expect(trayLine(page)).toHaveCount(0);
});

test('an expired sign-in can be put right without leaving', async ({
  page,
}) => {
  await openMix(page);
  const before = await ids(page);
  apple.override = (url) => (isLookUp(url) ? 403 : undefined);
  await choice(page).check();
  await expect(problem(page)).toContainText(
    'Apple signs you out every so often. Sign in again to add them.',
  );
  expect(await ids(page)).toEqual(before);
  await checkAccessibility(page);

  apple.override = undefined;
  apple.signInWindow = 'close';
  const signIn = problem(page).getByRole('button', {
    name: 'Sign in to Apple Music',
  });
  await signIn.click();
  await expect(problem(page)).toContainText('The sign-in window closed');
  apple.signInWindow = 'accept';
  await signIn.click();
  await expect(newRows(page)).toHaveCount(7);
  await expect(choice(page)).toBeFocused();
  expect(await hers(page)).toEqual(before);
});

test('leaving while it looks brings nothing in, and coming back looks again', async ({
  page,
}) => {
  await openMix(page);
  const release = holdSearch();
  await choice(page).check();
  await expect(trayLine(page)).toBeVisible();
  await page.goto('./#playlists');
  await button(page, 'Reshuffle Quiet Sunday').click();
  await expect(rows(page)).toHaveCount(7);
  apple.override = undefined;
  release();
  // These are for the playlist: at most one for every two of its songs.
  await expect(newRows(page)).toHaveCount(3);
  expect(Math.min(...gaps(await ids(page)))).toBeGreaterThanOrEqual(2);
});

test('being asked to slow down is information, and unticking removes it', async ({
  page,
}) => {
  await openMix(page);
  apple.override = (url) => (isLookUp(url) ? 429 : undefined);
  await choice(page).check();
  await expect(problem(page)).toContainText('Apple is asking us to slow down.');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(spoken(page)).toHaveText(/^New songs weren’t added\. Apple is/);
  await choice(page).uncheck();
  await expect(problem(page)).toHaveCount(0);
});

test('the music carries on as they arrive and go, and follows the list', async ({
  page,
}) => {
  await openMix(page);
  const before = await ids(page);
  await songs(page).nth(1).click();
  const plays = (id: string | undefined) =>
    expect.poll(() => heard(page)).toBe(`${id} playing`);
  await plays(before[1]);
  await addNew(page);
  await plays(before[1]);
  const order = await ids(page);
  const at = order.findIndex(isNew);
  for (let place = 2; place <= at; place++) {
    await finishSong(page);
    await plays(order[place]);
  }
  await expect(player(page)).toContainText(`${at + 1} of 22 · New · `);
  await expect(newRows(page).first().locator('.play')).toHaveAttribute(
    'aria-current',
    'true',
  );

  // It goes along with the song that is playing.
  await choice(page).uncheck();
  await expect.poll(() => heard(page)).toBe('');
  await expect(button(page, 'Play from the start')).toBeVisible();
  await expect(spoken(page)).toHaveText(
    'New songs taken out. Your own songs are in the same order. The music has stopped.',
  );

  await songs(page).nth(4).click();
  await plays(before[4]);
  await choice(page).check();
  await plays(before[4]);
  await choice(page).uncheck();
  await plays(before[4]);
  await finishSong(page);
  await plays(before[5]);
});

test('“Live recordings” applies to them, and isn’t said to leave them out', async ({
  page,
}) => {
  apple.edit = ({ id, attributes: { name } }) =>
    /^50(0[1-9]|10)\d{2}$/.test(id) ? { name: `${name} (Live)` } : {};
  await openMix(page);
  await addNew(page);
  const before = await hers(page);
  await openOptions(page);
  await page.getByRole('checkbox', { name: 'Live recordings' }).check();
  await expect(page.locator('ol .name', { hasText: '(Live)' })).toHaveCount(0);
  await expect(newRows(page)).not.toHaveCount(0);
  await expect(spoken(page)).toHaveText(
    'None of your songs are labelled live. Your own songs are in the same order.',
  );
  await expect(page.getByText('left out', { exact: false })).toHaveText([
    'Spread out, live recordings left out',
  ]);
  expect(await hers(page)).toEqual(before);
});

test('nothing can be changed during a save', async ({ page }) => {
  await openMix(page);
  await addNew(page);
  const before = await ids(page);
  const release = await holdSave(page);
  await button(page, 'Save playlist').click();
  await expect(choice(page)).toBeDisabled();
  await choice(page).click({ force: true });
  await expect(choice(page)).toBeChecked();
  await newRows(page).first().getByRole('checkbox').click({ force: true });
  await expect(newRows(page).first().getByRole('checkbox')).toBeChecked();
  release();
  await expect(heading(page)).toContainText('is saved');
  expect(apple.created[0]?.songIds).toEqual(before);
});

test('the options fold away, and say what is chosen', async ({ page }) => {
  await openMix(page);
  const summary = page.locator('.options summary');
  await expect(summary).toHaveText(
    /Shuffle options\s*Spread out, nothing left out/,
  );
  await expect(page.getByRole('radio')).toHaveCount(0);
  await tabTo(page, summary);
  await page.keyboard.press('Enter');
  await page.getByRole('radio', { name: 'Completely random' }).check();
  await page.getByRole('checkbox', { name: 'Covers' }).check();
  await expect(summary).toContainText('Completely random, covers left out');
  await button(page, 'Shuffle again').click();
  await expect(page.getByRole('radio')).toHaveCount(2);
});

for (const [name, viewport] of Object.entries(sizes)) {
  test(`her place stays as they arrive and go on ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openMix(page);
    // As in Safari, which doesn't keep the page still by itself.
    await page.addStyleTag({ content: 'html { overflow-anchor: none }' });
    const release = holdSearch();
    await choice(page).check();
    // The first whole row on the screen, with others above it.
    const place = await page.evaluate(() => {
      const all = [...document.querySelectorAll('ol .play')];
      all[8]?.scrollIntoView({ block: 'start' });
      const topOf = (row?: Element) => row?.getBoundingClientRect().top ?? 0;
      const row = all.find((row) => topOf(row) >= 0);
      return { id: row?.id, top: topOf(row) };
    });
    const moved = () =>
      page.evaluate(({ id = '', top }) => {
        const row = document.getElementById(id);
        return Math.abs((row?.getBoundingClientRect().top ?? 1e6) - top);
      }, place);
    release();
    await expect(newRows(page)).toHaveCount(7);
    await expect(page.getByText('7 are new.')).toHaveCount(1);
    expect(await moved()).toBeLessThanOrEqual(1);

    // Now with the box she presses in view, and songs above it that go.
    await choice(page).scrollIntoViewIfNeeded();
    const topOfBox = async () => (await choice(page).boundingBox())?.y ?? 0;
    const before = await topOfBox();
    await choice(page).uncheck();
    await expect(newRows(page)).toHaveCount(0);
    expect(Math.abs((await topOfBox()) - before)).toBeLessThanOrEqual(1);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`new songs are usable on ${name}, ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.setViewportSize(viewport);
      await openMix(page);
      await addNew(page);
      const added = (await ids(page)).filter(isNew);
      apple.playbackErrors = { [added[1] ?? '']: 'CONTENT_UNAVAILABLE' };
      const row = newRows(page).nth(1);
      const height = (await row.boundingBox())?.height;
      await row.locator('.play').click();
      await expect(row.locator('.play')).toBeDisabled();
      expect((await row.boundingBox())?.height).toBe(height);
      await newRows(page).nth(0).locator('.play').click();
      await expect(player(page)).toContainText('· New ·');
      await newRows(page).nth(2).getByRole('checkbox').uncheck();
      await checkAccessibility(page);
      await page.screenshot({
        path: `test-results/new-songs/${viewport.width}-${colorScheme}-list.png`,
      });
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: `test-results/new-songs/${viewport.width}-${colorScheme}-top.png`,
        fullPage: true,
      });
    });
  }
}

test('ticking the choice by keyboard keeps it in view', async ({ page }) => {
  await page.setViewportSize(sizes['a small phone']);
  await openMix(page);
  await tabTo(page, choice(page));
  await page.keyboard.press('Space');
  await expect(newRows(page)).toHaveCount(7);
  await expect(choice(page)).toBeFocused();
  await expect(choice(page)).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Space');
  await expect(newRows(page)).toHaveCount(0);
  await expect(choice(page)).toBeInViewport({ ratio: 1 });
});
