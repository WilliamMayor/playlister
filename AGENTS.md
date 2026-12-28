# Working on Playlister

What the app is and how to run it: `README.md`. The full plan is `build-plan.md` on Kando task #eda.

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
| `src/main.tsx` | Start-up |
| `src/visit.ts` | Whether she sees Welcome or the rest of the app, and signing out. Read it with `useVisit()` |
| `src/App.tsx` | App shell: header, footer, and which screen the address shows |
| `src/stores.ts` | Creates what the screens share, and does so afresh after signing out, when `close()` stops the old ones. Read it with `useStores()` and `useStore(store)` |
| `src/store.ts` | A tiny value holder that React can follow. No state library |
| `src/router.ts` | Screens live after the `#`: `parseHash`, `hashFor`, and scroll positions for Back |
| `src/screens/` | One file per screen |
| `src/ui/` | Shared components and wording, such as `Note`, `FailureNote`, `Toast` and `Cover` |
| `src/styles/` | `tokens.css` and `components.css`, started from `design/` |
| `src/picks/` | Her picks: rules (`picks.ts`), changes, loading and Undo (`picksStore.ts`), storage and album colours |
| `src/mix/` | The shuffled order: what it says about itself (`mix.ts`), its name, saving it (`mixStore.ts`) and storage. A mix never changes; shuffling makes another. A Shuffle button calls `mix.shuffle()` before going to `#shuffle`; any other way there keeps the order, unless her picks, what she leaves out or how she shuffles have changed. `reshuffleStore.ts` makes a mix straight from a playlist, in place of her picks. `labels.ts` tells from titles whether a song is live or a cover, and `leftOut.ts` words what was left out. A mix can have too few songs to save: check `hasTooFew` |
| `src/search/searchStore.ts` | When to search, retry or wait |
| `src/music/types.ts` | Shared data: `Song`, `Album`, `Playlist` and so on |
| `src/music/service.ts` | The `MusicService` interface |
| `src/music/errors.ts` | Every way a service call can fail |
| `src/music/createMusicService.ts` | The only place that creates a service. Without a token, one that lets nobody in |
| `src/music/apple/` | Apple Music service. #9jy lists what has and hasn't been checked against Apple |
| `src/music/fake.ts` | In-memory service and `makeSong`, for tests |
| `src/shuffle/shuffle.ts` | `shuffleSongs(songs, random, method)`, a pure function. The `ShuffleMethod` is `spread`, Playlister's own and the default, which keeps related songs apart (the comment at the top explains the trade-off), or `random`, where every order is equally likely. Both remove repeats first. Use the album groups it returns: grouping the result again can differ. Pass `Math.random`, or `createRandom(seed)` in tests |
| `browser-tests/` | Playwright tests. `mockApple.ts` stands in for Apple, with invented music, and can hold back, refuse or change any reply. `startSignedIn` skips Welcome |
| `public/` | Files published as they are, under the same name. `share-picture.png` is what chat apps show beside a link to the site. `scripts/share-picture.ts` draws it: don't edit it by hand |
| `docs/screenshots/` | Copied from `test-results/journey/`, where `journey.spec.ts` leaves pictures of each screen. Copy them again when a screen's looks change |
| `scripts/` | Build and test scripts. Node runs `.ts` files directly |
| `.github/workflows/` | Checks on pull requests, and publishing to GitHub Pages. Lint changes with `actionlint` |
| `.github/ISSUE_TEMPLATE/problem.yml` | The form behind "Report a problem" in the footer, which links to it by file name |
| `docs/going-live.md` | Publishing, the Apple key, and what keeps the site running |

Unit tests sit beside the code as `name.test.ts`.

To avoid collisions while tasks run in parallel, keep to your task's own files and folder where you can. When you replace a placeholder service, keep its exported function's name and arguments.

## Conventions

- **Screens use `MusicService` only**, never a particular service.
- **Failures:** service methods reject with `MusicServiceError`; switch on `error.failure.kind`. Finding nothing is not a failure, and resolves with empty lists. An aborted request rejects with the signal's reason, which screens should ignore.
- **Signing in:** use `SignInButton`, or call `signIn()` first thing in the click handler. After any wait, the browser may block Apple's window.
- **Speaking to screen readers:** call `announce(text)` from `useStores()`. `Toast` and problem `Note`s announce themselves.
- **Songs that can't be played:** `search` and `getAlbumSongs` return them marked `unavailable`. Show them, but don't offer to add them. `addSongs` in `picks.ts` leaves them out, so they never reach a mix. `getPlaylistSongs` lists them separately.
- **Missing data is normal.** Album, disc, track and ISRC are optional on `Song`.
- **Changing `types.ts`, `service.ts` or `errors.ts`** affects other tasks. Comment on each task that depends on them, and update the fake.
- **Imports** include the file extension (`./types.ts`).
- **Addresses:** the site is served by a static host, and must also work from a sub-path, as the browser tests run it. Never write a root-relative address like `/logo.svg`; import the asset, or use `import.meta.env.BASE_URL`. Pages can't have their own paths (`/search` would be a 404 on reload), so use the hash if you need one. The one exception is the link preview in `index.html`, which needs whole addresses: it takes them from `siteUrl` in `vite.config.ts`.
- **Accessibility:** WCAG 2.2 AA, from 320px wide.
- **Apple:** no Apple logos, icons, fonts or copied screens. "Apple Music" appears only as plain text.
- **Dependencies:** add one only when it clearly earns its place, and say why in the commit.
- **Commits:** small, with messages that explain why.

## Secrets

- Never commit, print or paste a private key or a token. Git ignores `*.p8` and `.env*`; keep it that way.
- The build reads the signed developer token from `VITE_APPLE_MUSIC_TOKEN`. Anything named `VITE_*` ends up in the public page, so the private key must never be in one.
- Only the `token` job in `deploy.yml` may use the private key. Keep `npm ci` and other third-party code out of that job, and never use `pull_request_target`.

## Review, merge and hand on

**Pushing `main` updates the live site** at <https://playlister.williammayor.co.uk/>, and the repo is public. Push only `main`, only as step 3 below, and never force-push. Don't change GitHub's settings, secrets or variables; ask billy. billy decided this on 2026-12-27, and it replaces "Nobody pushes" in `build-plan.md`. Otherwise, if billy or `build-plan.md` says something different from this section, that wins.

1. **Build** on your task's branch. Get `npm run check` passing, commit, comment on the task, and delegate it to **reviewer**.
2. **Review.** The reviewer saves `review.md` on the task and delegates it back to whoever built it, even when approved, saying "Approved, please merge" or "Changes needed".
3. **Merge**, once approved:
   1. In your worktree, `git merge main`, fix conflicts, then `npm ci` and `npm run check`.
   2. `git -C /var/home/wmayor/Projects/playlister merge --no-ff <branch>`. That folder has `main` checked out. Don't work in it, and leave it clean and on `main`. If git says it is locked, another agent is merging, so try again. If it conflicts, run `git -C /var/home/wmayor/Projects/playlister merge --abort` and go back to step 1.
   3. `git -C /var/home/wmayor/Projects/playlister push origin main`. First check with `git log origin/main..main` that everything it would send has been reviewed. If GitHub refuses because it has newer commits, don't force it: `git fetch`, then merge `origin/main` as in step 1.
   4. Check that the **Deploy** run for your commit passes, with `gh run list` and `gh run view`. If it fails, the site stays as it was. Fix it, or comment on what failed.
   5. Move the task to **review**, which means "merged and live, waiting for billy to mark it done".
4. **Start what is next.** In the task table in `build-plan.md`, find the tasks that needed yours. Delegate each one to the agent listed if everything it needs is merged, it is still in To do and it has no delegate. Check with `git log main --merges` and the task's status. Never delegate #9jy, which is for billy.
5. **Clear your own delegation** last, because that ends your session.

If a task has no commits, skip the merge. It counts as merged when it moves to review.

When stuck:

- For a choice that can be undone, take the sensible option, record it in a comment and carry on.
- After two rounds of "changes needed", or for a question about scope, comment on #eda, delegate **#eda** to planner, and clear your own delegation.
- Put follow-ups you don't need for your own criteria in child tasks of #eda, assigned to billy, with no delegate.
