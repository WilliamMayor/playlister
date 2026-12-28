# Working on Playlister

What the app is and how to run it: `README.md`.

## Commands

Run `npm ci` first: each git worktree needs its own `node_modules`. If `npm` isn't on your PATH, use `mise exec -- npm …`.

| Command | Does |
|---|---|
| `npm run check` | Every check. Must pass before review and before merging. Ignores any Apple token and leaves a build with no token in `dist/` |
| `npm run dev` | Dev server. Stays on Welcome without an Apple token: see `docs/going-live.md` |
| `npm run lint:fix` | Fixes formatting, import order and simple lint problems |
| `npm test -- src/music` | Unit tests under one path |
| `npm run build:tests && npm run test:browser -- -g "name"` | Browser tests matching a name |

Browser tests run against two builds: `dist-mock-apple/`, which has a made-up Apple token, and `dist/`, which has none and runs only the `*.no-token.spec.ts` tests. So rebuild after a change or you will test the old build. They run in a container with **no network**, so anything from Apple must be mocked with `page.route`. That also lets several worktrees test at once, but do only one run at a time in each worktree. A failed test leaves a trace in `test-results/`.

`@playwright/test` is pinned to an exact version because it must match the container image. Upgrading it means pulling the new image (about 3 GB).

## Layout

| Path | Holds |
|---|---|
| `src/main.tsx` | Start-up. Inside another site's frame, shows `FramedScreen` and starts nothing else |
| `src/visit.ts` | Whether she sees Welcome or the rest of the app, and signing out. Read it with `useVisit()` |
| `src/App.tsx` | App shell: header, footer, and which screen the address shows |
| `src/stores.ts` | Creates what the screens share, and does so afresh after signing out, when `close()` stops the old ones. Read it with `useStores()` and `useStore(store)` |
| `src/store.ts` | A tiny value holder that React can follow. No state library |
| `src/router.ts` | Screens live after the `#`: `parseHash`, `hashFor`, and scroll positions for Back |
| `src/screens/` | One file per screen |
| `src/ui/` | Shared components and wording, such as `Note`, `FailureNote`, `Toast` and `Cover` |
| `src/styles/` | `tokens.css` and `components.css`, started from `design/` |
| `src/picks/` | Her picks: rules (`picks.ts`), changes, loading and Undo (`picksStore.ts`), storage and album colours. A pick also remembers if she has turned it off in the mix, so that lasts until she removes it |
| `src/mix/` | The shuffled order: what it says about itself (`mix.ts`), its name, saving it (`mixStore.ts`) and storage. A mix never changes; shuffling makes another. `mix.songs` is what the list shows and `mix.on` is what is saved, so anything said about the mix must be true of `mix.on`. Turning a song on or off keeps the same `songs`. A Shuffle button calls `mix.shuffle()` before going to `#shuffle`; any other way there keeps the order, unless her picks, what she leaves out or how she shuffles have changed. `reshuffleStore.ts` makes a mix straight from a playlist, in place of her picks. `labels.ts` tells from titles whether a song is live or a cover, and `leftOut.ts` words what was left out. `newSongs.ts` chooses and places songs she didn't pick, and `newSongsWords.ts` has the wording. They are in `songs` but not in `hers`, which is what tells one order from another, and never in `from`, which is what her picks are compared with. Finding them can take a while, so the store drops any answer that no longer fits. A mix can have too few songs to save: check `hasTooFew`, and `tooFewOnWords` for when she turned them off |
| `src/player/` | Playing the mix. `playerStore.ts` follows the mix, so a new order of hers stops the music, and says what went wrong. Turning songs on or off, or new songs coming and going, doesn't: it only changes what comes next, unless the song playing goes. Anything that announces a new order wraps its words in `player.tellStopped()`. `playerWords.ts` has the messages |
| `src/search/searchStore.ts` | When to search, retry or wait |
| `src/music/types.ts` | Shared data: `Song`, `Album`, `Playlist` and so on |
| `src/music/service.ts` | The `MusicService` interface |
| `src/music/errors.ts` | Every way a service call can fail |
| `src/music/createMusicService.ts` | The only place that creates a service. Without a token, one that lets nobody in |
| `src/music/apple/` | Apple Music service. `related.ts` finds songs like hers by new artists, for `getRelatedSongs`. What counts as a good match is all in `goodMatches.ts`, with the reasons. `player.ts` plays songs through MusicKit, giving it a few at a time because Apple refuses too many lookups at once |
| `src/music/fake.ts` | In-memory service and `makeSong`, for tests |
| `src/shuffle/shuffle.ts` | `shuffleSongs(songs, random, method, off)`, a pure function. The `ShuffleMethod` is `spread`, Playlister's own and the default, which keeps related songs apart (the comment at the top explains the trade-off), or `random`, where every order is equally likely. Both remove repeats first, and set aside songs that are `off`. Use the album groups it returns: grouping the result again can differ. Pass `Math.random`, or `createRandom(seed)` in tests |
| `browser-tests/` | Playwright tests. `mockApple.ts` stands in for Apple, with invented music, and can hold back, refuse or change any reply. `startSignedIn` skips Welcome. Import `test` and `expect` from `./test.ts`, which fails a test if the page's security policy refuses anything |
| `public/` | Files published as they are, under the same name. `share-picture.png` is what chat apps show beside a link to the site. `scripts/share-picture.ts` draws it: don't edit it by hand |
| `docs/screenshots/` | Copied from `test-results/journey/`, where `journey.spec.ts` leaves pictures of each screen. Copy them again when a screen's looks change |
| `scripts/` | Build and test scripts. Node runs `.ts` files directly |
| `.github/workflows/` | Checks on pull requests, and publishing to GitHub Pages. Lint changes with `actionlint` |
| `docs/going-live.md` | Publishing, the Apple key, and what keeps the site running |

Unit tests sit beside the code as `name.test.ts`.

To avoid collisions while tasks run in parallel, keep to your task's own files and folder where you can. When you replace a placeholder service, keep its exported function's name and arguments.

## Conventions

- **Screens use `MusicService` only**, never a particular service.
- **Failures:** service methods reject with `MusicServiceError`; switch on `error.failure.kind`. Finding nothing is not a failure, and resolves with empty lists. An aborted request rejects with the signal's reason, which screens should ignore.
- **Signing in:** use `SignInButton`, or call `signIn()` first thing in the click handler. After any wait, the browser may block Apple's window.
- **Speaking to screen readers:** call `announce(text)` from `useStores()`. `Toast` and problem `Note`s announce themselves.
- **Songs that can't be played:** `search` and `getAlbumSongs` return them marked `unavailable`. Show them, but don't offer to add them. `addSongs` in `picks.ts` leaves them out, so they never reach a mix. `getPlaylistSongs` lists them separately, and `getRelatedSongs` leaves them out.
- **Missing data is normal.** Album, disc, track and ISRC are optional on `Song`.
- **Changing `types.ts`, `service.ts` or `errors.ts`** affects other work in progress. Point it out when you hand your work over, and update the fake.
- **Imports** include the file extension (`./types.ts`).
- **Addresses:** the site is served by a static host, and must also work from a sub-path, as the browser tests run it. Never write a root-relative address like `/logo.svg`; import the asset, or use `import.meta.env.BASE_URL`. Pages can't have their own paths (`/search` would be a 404 on reload), so use the hash if you need one. The exceptions, which need whole addresses and take them from `siteUrl` in `vite.config.ts`, are the link preview in `index.html` and the link in `FramedScreen`.
- **What the page may load:** only what `securityPolicy` in `vite.config.ts` lists. Anything from a new address, even a picture, is refused until you add it there. The policy is only in builds, so the dev server won't show you. Apple's real player isn't used in the browser tests, so try real music after changing the policy.
- **Accessibility:** WCAG 2.2 AA, from 320px wide.
- **Apple:** no Apple logos, icons, fonts or copied screens. "Apple Music" appears only as plain text.
- **Dependencies:** add one only when it clearly earns its place, and say why in the commit.
- **Commits:** small, with messages that explain why.

## Secrets

- Never commit, print or paste a private key or a token. Git ignores `*.p8` and `.env*`; keep it that way.
- The build reads the signed developer token from `VITE_APPLE_MUSIC_TOKEN`. Anything named `VITE_*` ends up in the public page, so the private key must never be in one.
- Only the `token` job in `deploy.yml` may use the private key. Keep `npm ci` and other third-party code out of that job, and never use `pull_request_target`.

## Review, then merge

1. **Build** on a branch. Get `npm run check` passing and commit.
2. **Review.** Someone other than the builder reviews the branch. Fix what they find and have it checked again, until they approve it. Nothing is merged or pushed during review.
3. **Merge** to the local `main` once the reviewer approves. Don't wait to ask billy. See below.
4. **Close** the branch and worktree, then say what changed, how to try it, and that it is merged but not pushed.

**Only billy pushes.** Never push unless billy explicitly tells you to. The reviewer's approval is not permission to push.

If something is unclear and the choice can be undone, take the sensible option, say so when you hand over, and carry on. Otherwise ask billy.

### Merging and closing

1. In your worktree, `git merge main`, fix conflicts, then `npm ci` and `npm run check`. If fixing conflicts changed how anything works, go back to review.
2. `git -C /var/home/wmayor/Projects/playlister merge --no-ff <branch>`. That folder has `main` checked out. Don't work in it, and leave it clean and on `main`. If git says it is locked, someone else is merging, so try again. If it conflicts, run `git -C /var/home/wmayor/Projects/playlister merge --abort` and go back to step 1.
3. Check that the merge is in `main`, and that `git status --ignored` in your worktree shows nothing worth keeping. Then, from `/var/home/wmayor/Projects/playlister`, run `git worktree remove <worktree>` and `git branch -d <branch>`. Never force either one: if git refuses, find out why. Close only your own branch and worktree.

### Pushing, only when billy tells you to

**Pushing `main` updates the live site** at <https://playlister.williammayor.co.uk/>, and the repo is public. Push only `main`, and never force-push. Don't change GitHub's settings, secrets or variables; ask billy.

1. Check with `git log origin/main..main` that billy has agreed to everything it would send, as `main` can hold merged work billy hasn't seen, then `git -C /var/home/wmayor/Projects/playlister push origin main`. If GitHub refuses because it has newer commits, don't force it: `git fetch`, then merge `origin/main` into a branch and that into `main`, as in "Merging and closing".
2. Check that the **Deploy** run for your commit passes, with `gh run list` and `gh run view`. If it fails, the site stays as it was. Fix it, or tell billy what failed.
