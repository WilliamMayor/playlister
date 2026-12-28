import { expect, type Page, test } from '@playwright/test';
import { checkAccessibility } from './accessibility.ts';
import { type MockApple, mockApple, startSignedIn } from './mockApple.ts';
import { openOptions } from './shuffleOptions.ts';

const LIBRARY = '/v1/me/library/playlists';
let apple: MockApple;

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const message = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });
const nameBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Playlist name' });
const toast = (page: Page) => page.locator('.toast');
/** What screen readers were last told, apart from the Undo message. */
const announcement = (page: Page) => page.locator('p[role=status]');

/**
 * A song in her library, with the catalogue song it came from. Songs 0 to 4 are
 * the first album, and so on. Its ID is 1000 more than its number.
 */
function track(index: number, name = `Song ${index}`) {
  const album = Math.floor(index / 5);
  const attributes = {
    name,
    artistName: `Artist ${album}`,
    albumName: `Album ${album}`,
    trackNumber: (index % 5) + 1,
    discNumber: 1,
  };
  const id = String(1000 + index);
  return {
    id: `i.${index}`,
    type: 'library-songs',
    attributes: { ...attributes, playParams: { id: `i.${index}` } },
    relationships: {
      catalog: {
        data: [
          {
            id,
            type: 'songs',
            attributes: {
              ...attributes,
              url: `https://music.apple.com/gb/album/x/${500 + album}?i=${id}`,
              playParams: { id },
            },
          },
        ],
      },
    },
  };
}
const goneTrack = (name: string) => ({
  id: `i.${name}`,
  type: 'library-music-videos',
  attributes: { name, artistName: 'Someone' },
});

/** Her library has one playlist, with these tracks. */
const libraryOf = (name: string, tracks: object[]) => (path: string) =>
  path.includes('/tracks')
    ? { data: tracks, meta: { total: tracks.length } }
    : { data: [{ id: 'p.1', attributes: { name } }] };

test.beforeEach(async ({ page }) => {
  apple = await mockApple(page);
  await page.clock.setFixedTime(new Date(2027, 0, 14, 12));
  await startSignedIn(page);
});

/** Adds the 3 songs of Real Album, in a mix called "Mine". */
async function makeMix(page: Page) {
  await page.goto('./#search/real');
  await button(page, 'Add all 3 songs on Real Album').click();
  await button(page, 'Shuffle 3 songs').click();
  await nameBox(page).fill('Mine');
}

test('a playlist Playlister made gets a new order, saved as a new playlist', async ({
  page,
}) => {
  // Already shuffled: 4 albums of 5 songs, in rotation.
  const before = Array.from(
    { length: 20 },
    (_, place) => (place % 4) * 5 + ((Math.floor(place / 4) * 2) % 5),
  );
  apple.respond = libraryOf(
    '27 Dec shuffle',
    before.map((index) => track(index)),
  );
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') {
      requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  await page.goto('./#playlists');
  await expect(page.getByText('The original stays as it is.')).toBeVisible();
  await button(page, 'Reshuffle 27 Dec shuffle').click();
  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(nameBox(page)).toHaveValue('14 Jan shuffle');
  await expect(toast(page)).toHaveCount(0);
  await button(page, 'Save playlist').click();
  await expect(title(page)).toHaveText('“14 Jan shuffle” is saved');
  await expect(page.getByText('Come back for a new order')).toBeVisible();

  expect(apple.created).toHaveLength(1);
  expect(apple.created[0]?.name).toBe('14 Jan shuffle');
  const after = (apple.created[0]?.songIds ?? []).map(
    (id) => Number(id) - 1000,
  );
  expect(after).not.toEqual(before);
  expect(after.toSorted()).toEqual(before.toSorted());
  // The shuffle's promise for four equal albums: at least 3 places apart.
  after.forEach((song, place) => {
    for (const near of after.slice(place + 1, place + 3)) {
      expect(Math.floor(near / 5)).not.toBe(Math.floor(song / 5));
    }
  });
  expect(requests).toEqual([`POST ${LIBRARY}`]);

  // The same one again, that day.
  await page.goto('./#playlists');
  await button(page, 'Reshuffle 27 Dec shuffle').click();
  await expect(nameBox(page)).toHaveValue('14 Jan shuffle 2');
});

test('what she leaves out applies to a playlist too, and Undo still works', async ({
  page,
}) => {
  await makeMix(page);
  const live = page.getByRole('checkbox', { name: 'Live recordings' });
  await openOptions(page);
  await live.check();
  apple.respond = libraryOf('Gigs', [
    track(0),
    track(5, 'Encore (Live)'),
    goneTrack('Video'),
  ]);
  await page.goto('./#playlists');
  await button(page, 'Reshuffle Gigs').click();
  await expect(title(page)).toHaveText('Not enough songs for a mix');
  await expect(title(page)).toBeFocused();
  await expect(message(page, 'Only “Song 0” is left')).toBeVisible();
  await expect(message(page, '1 song can’t be used')).toBeVisible();
  await checkAccessibility(page);

  await live.uncheck();
  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(message(page, '1 song can’t be used')).toBeVisible();
  await expect(announcement(page)).toHaveText(
    'Live recordings are back in. Shuffled again, 2 songs.',
  );
  // The other message is still there, but mustn't be read out over this one.
  await live.check();
  await expect(announcement(page)).toHaveText(/^Only “Song 0” is left/);

  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(title(page)).toHaveText('Your playlists');
  await page.goto('./#shuffle');
  await expect(title(page)).toHaveText('Here’s your mix');
  await expect(nameBox(page)).toHaveValue('Mine');
  await expect(page.getByRole('main').locator('ol .name')).toHaveCount(3);
});

test('a long playlist shows progress, and can be stopped', async ({ page }) => {
  await makeMix(page);
  let release: (() => void) | undefined;
  apple.respond = async (path) => {
    if (!path.includes('/tracks')) return libraryOf('Long', [])(path);
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    const offset = Number(/offset=(\d+)/.exec(path)?.[1] ?? 0);
    return {
      data: Array.from({ length: 100 }, (_, index) => track(offset + index)),
      meta: { total: 300 },
      ...(offset < 200 && {
        next: `${LIBRARY}/p.1/tracks?offset=${offset + 100}`,
      }),
    };
  };
  const releaseNext = async () => {
    await expect.poll(() => release !== undefined).toBe(true);
    release?.();
    release = undefined;
  };
  await page.goto('./#playlists');
  await button(page, 'Reshuffle Long').click();
  await expect(message(page, 'Reshuffling “Long”')).toBeInViewport();
  await expect(button(page, 'Stop reshuffling Long')).toBeFocused();
  await expect(announcement(page)).toHaveText('Reshuffling Long…');
  for (const name of ['Reshuffle Long', 'Add Long']) {
    await expect(button(page, name)).toHaveAttribute('aria-disabled', 'true');
  }
  await releaseNext();
  await expect(
    page.getByRole('progressbar', { name: '100 of 300 songs' }),
  ).toBeVisible();
  await checkAccessibility(page);
  await page.keyboard.press('Enter');
  await expect(message(page, '“Long” wasn’t reshuffled')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await expect(announcement(page)).toHaveText(
    '“Long” wasn’t reshuffled. You stopped it before it finished. Your picks haven’t changed.',
  );
  await expect(button(page, 'Shuffle 3 songs')).toBeVisible();

  // So does Clear all, which can still be undone.
  release = undefined;
  await button(page, 'Reshuffle Long').click();
  await expect(button(page, 'Stop reshuffling Long')).toBeVisible();
  await button(page, 'Clear all').click();
  await expect(message(page, 'Reshuffling “Long”')).toBeHidden();
  await expect(toast(page)).toContainText('Cleared 3 songs');
  await button(page, 'Undo').click();
  await expect(button(page, 'Shuffle 3 songs')).toBeVisible();

  // Leaving stops it too, and the next screen says so, once.
  release = undefined;
  await button(page, 'Reshuffle Long').click();
  await expect(button(page, 'Stop reshuffling Long')).toBeVisible();
  await page.getByRole('link', { name: 'Search', exact: true }).click();
  await expect(page).toHaveTitle('Find music – Playlister');
  await expect(
    page
      .getByRole('main')
      .getByText('It stopped when you left Your playlists.'),
  ).toBeVisible();
  await page.goto('./#shuffle');
  await expect(nameBox(page)).toHaveValue('Mine');
  await expect(message(page, '“Long” wasn’t reshuffled')).toBeHidden();
});

test('a playlist without enough songs changes nothing', async ({ page }) => {
  await makeMix(page);
  const cases: [object[], string][] = [
    [[], 'It has no songs in it.'],
    [[track(1)], 'It has only one song, and a mix needs at least two.'],
    [
      [track(1), goneTrack('A Video')],
      'Only one of its songs can be used, and a mix needs at least two.',
    ],
    [[track(1), track(1)], 'Without repeats it has only one song,'],
  ];
  for (const [tracks, reason] of cases) {
    apple.respond = libraryOf('Small', tracks);
    await page.goto('./#playlists');
    await button(page, 'Reshuffle Small').click();
    await expect(message(page, '“Small” wasn’t reshuffled')).toBeVisible();
    await expect(page.getByRole('main').getByText(reason)).toBeVisible();
    await expect(button(page, 'Shuffle 3 songs')).toBeVisible();
    if (tracks.length === 2 && reason.startsWith('Only')) {
      await page.getByText('Show the song').click();
      await expect(page.getByText('A Video')).toBeVisible();
      await checkAccessibility(page);
    }
    await page.goto('./#shuffle');
    await expect(nameBox(page)).toHaveValue('Mine');
  }
});

test('reshuffling waits for a save, and Undo waits for the next one', async ({
  page,
}) => {
  apple.respond = libraryOf('List', [track(1), track(6), goneTrack('Video')]);
  let release = () => {};
  await page.route('https://api.music.apple.com/v1/me/**', async (route) => {
    if (route.request().method() === 'POST') {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    }
    await route.fallback();
  });
  await makeMix(page);
  await button(page, 'Save playlist').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await page.goto('./#playlists');
  const reshuffle = button(page, 'Reshuffle List');
  await expect(reshuffle).toHaveAttribute('aria-disabled', 'true');
  await expect(reshuffle).toHaveAccessibleDescription(
    'You can reshuffle once “Mine” has finished saving.',
  );
  await expect(button(page, 'Add List')).toHaveAttribute(
    'aria-disabled',
    'false',
  );
  await checkAccessibility(page);
  await reshuffle.click({ force: true });
  await expect(page).toHaveTitle('Your playlists – Playlister');
  release();
  await expect(message(page, '“Mine” is saved')).toBeVisible();
  await expect(reshuffle).toHaveAttribute('aria-disabled', 'false');

  await reshuffle.click();
  await expect(toast(page)).toContainText('Replaced your 3 picks');
  apple.createStatus = 429;
  await button(page, 'Save playlist').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  release();
  await expect(page.getByRole('alert')).toContainText('wasn’t saved');
  await expect(toast(page)).toContainText('Replaced your 3 picks');
  await button(page, 'Undo').click();
  await expect(page).toHaveTitle('Your playlists – Playlister');
  await expect(button(page, 'Shuffle 3 songs')).toBeVisible();
});

test('signed out while reshuffling, then signing in again', async ({
  page,
}) => {
  const library = libraryOf('List', [track(1), track(6)]);
  apple.respond = library;
  await page.goto('./#playlists');
  await expect(button(page, 'Reshuffle List')).toBeVisible();
  apple.respond = (path) => (path.includes('/tracks') ? 403 : library(path));
  await button(page, 'Reshuffle List').click();
  await expect(message(page, 'Please sign in again')).toHaveCount(1);
  apple.respond = library;
  await button(page, 'Sign in to Apple Music').click();
  await expect(title(page)).toHaveText('Here’s your mix');
});

test('very long names wrap at 320px', async ({ page }) => {
  const long = 'L'.repeat(60);
  apple.respond = libraryOf(long, [track(1), track(1), goneTrack(long)]);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('./#playlists');
  await button(page, `Reshuffle ${long}`).click();
  await page.getByText('Show the song').click();
  await checkAccessibility(page);
  await page.screenshot({
    path: 'test-results/reshuffling/too-few-small-phone.png',
  });
});
