import { expect, test } from '@playwright/test';

const site = 'https://playlister.williammayor.co.uk/';
const title = 'Playlister: properly shuffled playlists for Apple Music';
const description =
  'Playlister keeps songs from the same album well apart, and saves the mix as a new playlist. It’s free, but you need an Apple Music subscription.';
const alt =
  'Playlister: playlists that feel properly shuffled. Above the words, coloured bars are grouped by colour, one colour for each album. Below them, the same bars are mixed so that no two of the same colour touch.';

// Chat apps read the page as it is served, and run no JavaScript.
test.use({ javaScriptEnabled: false });

test('a shared link has a title, a description and a picture', async ({
  page,
  request,
}) => {
  await page.goto('./');
  await expect(page).toHaveTitle(title);
  const tags = await page
    .locator('meta[property], meta[name]')
    .evaluateAll((metas) =>
      metas.map((meta) => [
        meta.getAttribute('property') ?? meta.getAttribute('name'),
        meta.getAttribute('content'),
      ]),
    );
  const picture = `${site}share-picture.png`;
  expect(Object.fromEntries(tags)).toMatchObject({
    description,
    'og:type': 'website',
    'og:site_name': 'Playlister',
    'og:locale': 'en_GB',
    'og:url': site,
    'og:title': title,
    'og:description': description,
    'og:image': picture,
    'og:image:type': 'image/png',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': alt,
    'twitter:card': 'summary_large_image',
    'twitter:image:alt': alt,
  });

  // The real address can't be reached from here, so look in the same place in
  // this build.
  const response = await request.get(picture.replace(site, './'));
  expect(response.headers()['content-type']).toBe('image/png');
  const png = await response.body();
  // Where a PNG file gives its width and height.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});
