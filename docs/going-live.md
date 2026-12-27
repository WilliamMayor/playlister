# Going live

How to put Playlister on the web for free, and connect it to Apple Music. You don't need to have used Apple's developer site before.

| Part | Gets you | Costs |
|---|---|---|
| [1. Publish the demo](#1-publish-the-demo) | The site online, in demo mode | Nothing |
| [2. Get a key from Apple](#2-get-a-key-from-apple) | The three things Apple Music needs | 99 USD a year, or your local price |
| [3. Switch on Apple Music](#3-switch-on-apple-music) | Real sign-in and saving | Nothing more |

You can stop after part 1 and come back. Read [Keeping it running](#keeping-it-running) once you finish part 3.

## How it works

Apple gives you a **private key**, a small `.p8` file. Whoever has it can act as you with Apple Music, so it must stay secret. It is stored in one place online: a GitHub Actions secret.

Each time the site is published, GitHub uses the key to sign a **token**, and puts only the token in the page. Anyone can read the token there, and that is how Apple means it to work. It lasts 180 days, and it is marked as only for your site's address, so Apple should refuse it from any other website.

## 1. Publish the demo

You need a [GitHub](https://github.com) account.

**Before you start:** free GitHub Pages needs a **public** repository, so everyone can see the code, its whole history, and the name and email address on every commit. To see which addresses those are, run `git log --format='%an <%ae>' | sort -u` in the project folder. Changing them is much easier before you publish than after.

1. On GitHub, choose **+**, then **New repository**. Name it `playlister`, choose **Public**, leave everything else empty, and choose **Create repository**.
2. In the project folder, run this with your GitHub username in place of `USERNAME`. It sends only the `main` branch.

   ```sh
   git remote add origin https://github.com/USERNAME/playlister.git
   git push -u origin main
   ```

3. In the repository, open **Settings**, then **Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab and choose **Deploy** on the left. The push in step 2 started a run, which fails if it got ahead of step 3. If so, choose **Run workflow**, then **Run workflow** again.
5. Wait for a green tick, which takes a few minutes. The site is at `https://USERNAME.github.io/playlister/`.

**Turn on failure emails now.** GitHub may not send them unless you ask, and they are how you'll hear that the site needs attention. Open your own [notification settings](https://github.com/settings/notifications), find **Actions** under **System**, choose **Email** and **Only notify for failed workflows**, and save.

## 2. Get a key from Apple

### Join the Apple Developer Program

You need an Apple Account with two-factor authentication turned on, in your legal name. A nickname delays approval.

1. Go to [developer.apple.com/programs/enroll](https://developer.apple.com/programs/enroll/) and choose **Start your enrollment**.
2. Sign in, and enrol as an **individual**.
3. Give your details, accept the agreement and pay. Apple may take a while to approve you, so wait for its email before going on.

### Find your team ID

Sign in at [developer.apple.com/account](https://developer.apple.com/account) and find **Membership details**. Note the **Team ID**, which is 10 letters and digits.

### Register the app

Apple calls this a media identifier, or Media ID.

1. Open [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list) and choose **Identifiers** in the sidebar.
2. Choose the add button (**+**), select **Media IDs**, then **Continue**.
3. For the description, enter `Playlister`. People see this name when they sign in.
4. For the identifier, enter `media.io.github.USERNAME.playlister`, with your GitHub username.
5. Turn on **MusicKit**, choose **Continue**, check the details, then choose **Register**.

### Create the key

1. Choose **Keys** in the sidebar, then the add button (**+**).
2. Enter a name, such as `Playlister`.
3. Tick **Media Services**. If it is greyed out, the Media ID above isn't registered yet. If there is a **Configure** button, use it to pick the Media ID.
4. Choose **Continue**, check the details, and confirm.
5. Choose **Download**. **Apple lets you do this only once.** The file is called something like `AuthKey_ABC123DEFG.p8`.
6. Note the **Key ID**, which is 10 letters and digits. You can come back to this page to find it.

Move the file somewhere safe and private, such as a password manager. Keep it out of the project folder, and never paste it into an email, a chat or a task.

## 3. Switch on Apple Music

In the GitHub repository, open **Settings**, then **Secrets and variables**, then **Actions**. There are two tabs, and it matters which one you use.

1. On the **Secrets** tab, choose **New repository secret**:

   | Name | Value |
   |---|---|
   | `APPLE_MUSIC_PRIVATE_KEY` | Everything in the `.p8` file, including the `BEGIN` and `END` lines. Open it in a plain text editor to copy it |

2. On the **Variables** tab, choose **New repository variable** twice:

   | Name | Value |
   |---|---|
   | `APPLE_MUSIC_KEY_ID` | Your key ID |
   | `APPLE_TEAM_ID` | Your team ID |

   These two aren't secret, because anyone can read them in the token. Put them under Secrets and publishing will fail.

3. Open **Actions**, then **Deploy**, and choose **Run workflow**.
4. When it finishes, open the site and sign in with an Apple Account that has an Apple Music subscription.

If the run fails, open it and choose **Sign the Apple token**. The message names the setting that is wrong, and never shows what is in it.

## Keeping it running

The site publishes itself again every Monday with a new token, so normally it has about six months in hand.

**The catch:** in a public repository, GitHub [turns off scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) after 60 days without activity. That turns off the whole Deploy workflow. The site keeps working until its last token runs out, up to 180 days later, and then nobody can sign in.

**You'll be warned first.** Once the latest commit is 40 days old, each Monday's run publishes the site as usual and then fails on purpose, so GitHub emails you. That gives you two or three emails before the 60 days are up.

**What to do** when you get one:

1. Open **Actions**, then **Deploy**. If GitHub says the workflow is disabled, choose **Enable workflow**.
2. Push a commit. An empty one is enough:

   ```sh
   git commit --allow-empty -m "Keep the site publishing"
   git push
   ```

If you miss every email, you still have about four months to do this before sign-in stops.

**Set two calendar reminders** in case the emails don't reach you:

- **Every four months:** check that **Deploy** on the Actions tab has run in the last week.
- **Every year:** renew the Apple Developer membership. The key depends on it.

## Run it on your own computer with real Apple Music

A token only works at the address it was made for, so your own computer needs its own. Finish part 2 first.

1. In the project folder, run this with your own file, key ID and team ID:

   ```sh
   token=$(
     APPLE_MUSIC_PRIVATE_KEY="$(cat ~/path/to/AuthKey_ABC123DEFG.p8)" \
     APPLE_MUSIC_KEY_ID=ABC123DEFG \
     APPLE_TEAM_ID=DEF123GHIJ \
     APPLE_MUSIC_ORIGIN=http://localhost:5173 \
     node scripts/apple-token.ts
   ) && echo "VITE_APPLE_MUSIC_TOKEN=$token" > .env.local
   ```

   If `node` isn't found, use `mise exec -- node scripts/apple-token.ts` for the last line inside the brackets.

2. Start the app on exactly that address, then open <http://localhost:5173>:

   ```sh
   npm run dev -- --strictPort
   ```

Git ignores `.env.local`, so it won't be published. Delete it to go back to demo mode. Run step 1 again if the token runs out.

## If something goes wrong

| What you see | What to do |
|---|---|
| **Sign the Apple token** fails at the `configure-pages` step | Pages isn't switched on. Do part 1, step 3 |
| It says `APPLE_MUSIC_ORIGIN` is wrong | Your site has a custom domain without HTTPS. Turn on **Enforce HTTPS** in **Settings**, **Pages** |
| It says the key ID or team ID is missing, but you added it | It is saved as a secret. Delete it there, and add it under Variables |
| "The token was signed but did not reach this job" | The key ID or team ID is saved in both places. Delete the secret one |
| The site is still a demo | The settings are missing, or were added after the last run. Check part 3, then run **Deploy** again |
| Sign-in worked before and has stopped for everyone | Check that **Deploy** is enabled and has run lately, then that your Apple membership hasn't ended |
| Sign-in stopped after you changed the site's address | Run **Deploy** again, so the token is made for the new address |

**If the key may have leaked,** create a second key for the same Media ID, put it and its key ID in GitHub, and run **Deploy**. Once the site works, revoke the old key on Apple's **Keys** page. That stops every token it ever signed.

**To go back to a demo,** delete the secret and both variables, then run **Deploy**.
