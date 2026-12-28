import { checkAccessibility, sizes } from './accessibility.ts';
import { mockApple, startSignedIn } from './mockApple.ts';
import { expect, type Page, test } from './test.ts';

const site = 'https://playlister.williammayor.co.uk/';
const elsewhere = 'https://elsewhere.example/';

// Chrome asks before a page on the internet may use one on this computer.
test.use({ permissions: ['local-network-access'] });

/** Opens another site's page that shows Playlister inside it. */
async function openFramed(page: Page, baseURL: string | undefined) {
  await page.route(elsewhere, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Elsewhere</title>
        <iframe title="Playlister" src="${baseURL}#search/lanterns"
          style="border: 0; width: 100%; height: 90vh"></iframe></html>`,
    }),
  );
  await page.goto(elsewhere);
  return page.frameLocator('iframe');
}

test('inside another site, it only links to the real page', async ({
  page,
  baseURL,
}) => {
  await mockApple(page);
  await startSignedIn(page);
  const toApple: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('apple.com')) toApple.push(request.url());
  });
  const frame = await openFramed(page, baseURL);
  await expect(
    frame.getByRole('heading', { name: 'Open Playlister on its own page' }),
  ).toBeVisible();
  await expect(frame.getByRole('button')).toHaveCount(0);
  await expect(frame.getByRole('searchbox')).toHaveCount(0);
  expect(toApple).toEqual([]);

  await page.route(site, (route) => route.fulfill({ body: 'the real page' }));
  await frame.getByRole('link', { name: 'Open Playlister' }).click();
  // In place of the other site, not inside it.
  await expect(page).toHaveURL(site);
});

for (const [name, viewport] of Object.entries(sizes)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`no faults inside another site on ${name}, ${colorScheme}`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const frame = await openFramed(page, baseURL);
      await expect(
        frame.getByRole('link', { name: 'Open Playlister' }),
      ).toBeVisible();
      await checkAccessibility(page);
      const overflow = await frame
        .locator('html')
        .evaluate((html) => html.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
}
