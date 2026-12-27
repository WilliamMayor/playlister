# Playlister

A web app for Apple Music subscribers: pick songs and albums, and it saves them as a new playlist in an order that feels properly shuffled.

It runs entirely in the browser. It makes playlists and doesn't play music. Without an Apple developer token it offers only a demo, where nothing is saved to Apple Music.

Not affiliated with or endorsed by Apple.

## Run it

You need Node 26. [mise](https://mise.jdx.dev) installs it with `mise install`. If `npm` isn't on your PATH after that, put `mise exec --` in front of each command below.

```sh
npm ci         # install
npm run dev    # start, then open the address it prints
```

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
