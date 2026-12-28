# Playlister

A web app for Apple Music subscribers: pick songs and albums, and it saves them as a new playlist in an order that feels properly shuffled.

There are two ways to shuffle, and the app remembers which one you choose:

- **Spread out**, the default, keeps songs from the same album or artist apart where it can.
- **Completely random** is pure chance, so songs from the same album or artist can play in a row.

Press a song in the mix to hear it, and the rest follow in the order shown. So you can try an order, shuffle again if you don't like it, and save only the ones you want. On an iPhone or iPad, music may stop when it's locked or you switch app. To listen then, or in the car, save the playlist and play it in the Music app.

Every song in the mix has a box beside it. Untick any you don't want in the playlist: they stay in the list, so you can turn them back on, and your picks don't change. Playing passes over them too, unless you press one.

Tick **Add new songs** to mix in songs by similar artists that you haven't picked. Only good matches go in, so there may be just a few: never more than one for every two of yours, spread through the whole mix. Each is marked **New**, and you can turn off any you don't like. Shuffling again swaps those for others, if there are more good matches. Your own songs keep their order when you tick or untick it, and new songs never join your picks.

It runs entirely in the browser.

Not affiliated with or endorsed by Apple.

## Run it

You need an Apple Music subscription, and an Apple developer token, which takes a paid Apple Developer membership.

1. With [mise](https://mise.jdx.dev) installed, run this once in this folder. mise fetches the right version of Node by itself.

   ```sh
   mise exec -- npm ci
   ```

2. Make a token for your own computer, then start the app: follow [Run it on your own computer with real Apple Music](docs/going-live.md#run-it-on-your-own-computer-with-real-apple-music).

Without a token the app still opens, but only on its Welcome page, where nobody can sign in. The checks below need no token.

![Picking albums on a phone](docs/screenshots/phone-light-results-picked.png)

![Playing a song from the mix on a phone, with the next one turned off](docs/screenshots/phone-light-song-off.png)

![New songs mixed in on a phone, each with a badge](docs/screenshots/phone-light-new-songs.png)

More pictures are in [docs/screenshots](docs/screenshots). The music in them is invented.

The rest of this page writes just `npm`. If that isn't found, put `mise exec --` in front.

## Check it

```sh
npm run check         # everything below, in order

npm run lint          # Biome: lint, format and import order (lint:fix fixes them)
npm run typecheck
npm test              # unit tests
npm run build:tests   # the two builds that the browser tests use
npm run test:browser  # browser tests, with a stand-in for Apple Music
```

Browser tests run in Playwright's container image, so they need [Podman](https://podman.io) but no browser. The first run downloads the image, about 3 GB. `npm run build` makes the real site in `dist/`, and `npm run preview` serves it if you want to look at it yourself.

The build uses relative addresses, so it works from any path, including `/playlister/` on GitHub Pages.

To publish it, follow [docs/going-live.md](docs/going-live.md).

Working on the code? Read [AGENTS.md](AGENTS.md).
