import { mockApple } from './mockApple.ts';
import { expect, type Page, test } from './test.ts';

const elsewhere = 'https://elsewhere.example/';

test.beforeEach(async ({ page }) => {
  await mockApple(page);
  // Everything here would load if the policy let it.
  await page.route(
    (url) =>
      url.hostname !== 'localhost' && url.hostname !== 'js-cdn.music.apple.com',
    (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        headers: { 'access-control-allow-origin': '*' },
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
      }),
  );
  await page.goto('./');
  await expect(
    page.getByRole('button', { name: 'Sign in to Apple Music' }),
  ).toBeVisible();
});

const canFetch = (page: Page, address: string) =>
  page.evaluate(
    (url) =>
      fetch(url).then(
        () => true,
        () => false,
      ),
    address,
  );

/** Whether an element that loads `address` does so. */
const canLoad = (page: Page, tag: 'img' | 'script', address: string) =>
  page.evaluate(
    ([name, src]) =>
      new Promise<boolean>((resolve) => {
        const element = Object.assign(document.createElement(name), { src });
        element.onload = () => resolve(true);
        element.onerror = () => resolve(false);
        document.head.append(element);
      }),
    [tag, address] as const,
  );

test('nothing can be sent to or loaded from another site', async ({
  page,
  refused,
}) => {
  expect(await canFetch(page, elsewhere)).toBe(false);
  expect(await canLoad(page, 'img', `${elsewhere}a.svg`)).toBe(false);
  expect(await canLoad(page, 'script', `${elsewhere}a.js`)).toBe(false);
  await page.evaluate((action) => {
    const form = Object.assign(document.createElement('form'), { action });
    document.body.append(form);
    form.submit();
  }, elsewhere);
  await expect
    .poll(() => refused)
    .toEqual([
      `connect-src ${elsewhere}`,
      `img-src ${elsewhere}a.svg`,
      `script-src-elem ${elsewhere}a.js`,
      `form-action ${elsewhere}?`,
    ]);
  refused.length = 0;
});

test('code written into the page doesn’t run', async ({ page, refused }) => {
  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.ran = true';
    document.head.append(script);
    return 'ran' in window;
  });
  expect(ran).toBe(false);
  await expect.poll(() => refused).toEqual(['script-src-elem inline']);
  refused.length = 0;
});

for (const address of [
  'https://is1-ssl.mzstatic.com/image/thumb/a.svg',
  'https://store-033.blobstore.apple.com/a.svg',
]) {
  test(`artwork loads from ${new URL(address).hostname}`, async ({ page }) => {
    expect(await canLoad(page, 'img', address)).toBe(true);
  });
}

// Apple's real player isn't used in these tests, so this tries what it does.
test('Apple’s player can fetch and play songs', async ({ page, refused }) => {
  for (const host of ['play', 'aod-ssl', 'universal-activity-service']) {
    expect(await canFetch(page, `https://${host}.itunes.apple.com/`)).toBe(
      true,
    );
  }
  // The certificate Safari needs before it can play a whole song.
  expect(
    await canFetch(page, 'https://s.mzstatic.com/skdtool_2021_certbundle.bin'),
  ).toBe(true);
  // It handles the sound in a worker, made from code it already has.
  const answer = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const code = new Blob(['postMessage("works")']);
        const worker = new Worker(URL.createObjectURL(code));
        worker.onmessage = ({ data }) => resolve(data);
        worker.onerror = () => resolve('refused');
      }),
  );
  expect(answer).toBe('works');
  // Neither is real sound, so both fail to play, but the policy lets them try.
  await page.evaluate(async (preview) => {
    for (const src of [URL.createObjectURL(new Blob(['x'])), preview]) {
      await new Promise((resolve) => {
        const audio = new Audio(src);
        audio.onerror = resolve;
        audio.load();
      });
    }
  }, 'https://audio-ssl.itunes.apple.com/a.m4a');
  expect(refused).toEqual([]);
});
