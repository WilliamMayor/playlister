/**
 * Draws public/share-picture.png, which chat apps show beside a link to the
 * site. Not part of the build: run it again when the wording, the colours or
 * the shuffle change, look at the result, and commit it.
 *
 *   podman run --rm --init --network=none --volume "$PWD:/work:Z" \
 *     --workdir /work mcr.microsoft.com/playwright:v1.65.1-noble \
 *     node scripts/share-picture.ts
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import type { Song } from '../src/music/types.ts';
import { colourPicks } from '../src/picks/colours.ts';
import { createRandom } from '../src/shuffle/random.ts';
import { shuffleSongs } from '../src/shuffle/shuffle.ts';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url));
const font = (name: string, path: string) =>
  `@font-face { font-family: "${name}"; font-weight: 200 900; src: url(data:font/woff2;base64,${read(path).toString('base64')}); }`;

// The same songs as on Welcome, really shuffled, so that the picture is true.
const inOrder: Song[] = [8, 7, 6, 7].flatMap((length, album) =>
  Array.from({ length }, (_, index) => ({
    id: `${album}.${index}`,
    title: `Song ${album}.${index}`,
    artist: `Artist ${album}`,
    albumId: String(album),
    trackNumber: index + 1,
  })),
);
const { songs: hues } = colourPicks(inOrder);
const mixed = shuffleSongs(inOrder, createRandom(1)).songs;
const strip = (songs: readonly Song[]) =>
  `<div class="strip">${songs.map(({ id }) => `<i style="--h: ${hues.get(id)}"></i>`).join('')}</div>`;

// The words stay inside the middle 630 pixels, because some apps crop the
// picture to a square. They are large because a phone shows it a quarter of
// this size.
const page = `<!doctype html>
<style>
  ${font('Bricolage Grotesque Variable', 'node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2')}
  ${font('Figtree Variable', 'node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')}
  ${read('src/styles/tokens.css')}
  body {
    margin: 0;
    width: 1200px;
    height: 630px;
    display: grid;
    grid-template-rows: 140px 1fr 140px;
    background: var(--color-bg);
    color: var(--color-text);
    text-align: center;
  }
  .strip { display: flex; gap: 5px; }
  .strip i {
    flex: 1;
    background: oklch(var(--album-l) var(--album-c) var(--h));
  }
  .strip:first-child i { border-radius: 0 0 5px 5px; }
  .strip:last-child i { border-radius: 5px 5px 0 0; }
  .words { align-self: center; }
  p { margin: 0; }
  .name {
    font: var(--weight-display) 124px / 1 var(--font-display);
    letter-spacing: -0.03em;
  }
  .claim {
    margin-top: 22px;
    font: var(--weight-strong) 60px / 1.15 var(--font-body);
    color: var(--color-text-muted);
  }
</style>
${strip(inOrder)}
<div class="words">
  <p class="name">Playlister</p>
  <p class="claim">Playlists that feel<br>properly shuffled</p>
</div>
${strip(mixed)}`;

const browser = await chromium.launch();
const tab = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  // Light, because the dark version has no visible edge in a dark chat.
  colorScheme: 'light',
});
await tab.setContent(page);
await tab.evaluate(() => document.fonts.ready);
await tab.screenshot({ path: 'public/share-picture.png' });
await browser.close();
