# Playlister

A web app for Apple Music subscribers: pick songs and albums, and it saves them as a new playlist in an order that feels properly shuffled.

It runs entirely in the browser. It makes playlists and doesn't play music. Without an Apple developer token it offers only a demo, where nothing is saved to Apple Music.

Not affiliated with or endorsed by Apple.

## Try the demo

With [mise](https://mise.jdx.dev) installed, run these two commands in this folder. mise fetches the right version of Node by itself.

```sh
mise exec -- npm ci               # once, to install
mise exec -- npm run dev -- --open  # start it and open your browser
```

Press **Try the demo**. It searches real music, but nothing is saved to Apple Music. Press Ctrl+C in the terminal to stop it.

If searching says Apple is asking us to slow down, the example playlists under **Your playlists** still work.

![Picking albums on a phone](docs/screenshots/phone-light-results-picked.png)

More pictures are in [docs/screenshots](docs/screenshots). The music in them is invented.

The rest of this page writes just `npm`. If that isn't found, put `mise exec --` in front.

## Check it

```sh
npm run check         # everything below, in order

npm run lint          # Biome: lint, format and import order (lint:fix fixes them)
npm run typecheck
npm test              # unit tests
npm run build         # static site in dist/
npm run test:browser  # browser tests against dist/, so build first
```

Browser tests run in Playwright's container image, so they need [Podman](https://podman.io) but no browser. The first run downloads the image, about 3 GB. `npm run preview` serves `dist/` if you want to look at the build yourself.

The build uses relative addresses, so it works from any path, including `/playlister/` on GitHub Pages.

To publish it, or use real Apple Music on your own computer, follow [docs/going-live.md](docs/going-live.md).

Working on the code? Read [AGENTS.md](AGENTS.md).
