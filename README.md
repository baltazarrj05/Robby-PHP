# Together: a shared tasks, lists, notes and calendar app

A phone app for two people (or a small household). Each of you has your own account, and everything you add is shared: when one of you adds or changes something, it shows up on the other phone within a second or two.

- **Today**: what's overdue, what's on today, the next 7 days, tasks assigned to you and pinned notes
- **Tasks and reminders**: due date and time, an optional reminder, and who it's assigned to
- **Lists**: groceries, packing and so on. Either of you can check items off while the other is in the shop
- **Notes**: shared notes, which you can pin to the Today screen
- **Calendar**: a month view of events and dated tasks
- Works offline. Changes sync when you're back online
- Light and dark mode

It's a web app that installs to your home screen. It works on both iPhone and Android and doesn't need the App Store or Play Store. The app's code is in [`docs/`](docs/), and the shared data is stored in Firebase (Google's free tier is more than enough for two people).

---

## Setup (about 15 minutes, one time)

### 1. Create a Firebase project (free)

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Create a project**, name it something like `together`, and finish the wizard. You can turn Google Analytics off.
3. **Turn on sign-in:** in the left menu go to **Build → Authentication → Get started**. Under **Sign-in method**, choose **Email/Password**, switch on the first toggle and click **Save**.
4. **Create the database:** go to **Build → Firestore Database → Create database**. Pick a location near you and choose **Start in production mode**.
5. **Add the security rules:** in Firestore, open the **Rules** tab, delete what's there, paste in everything from [`firestore.rules`](firestore.rules) and click **Publish**. These rules make sure only you two can see your data.
6. **Get your config:** click the gear icon → **Project settings**. Under **Your apps**, click the **`</>`** (Web) icon, give it any nickname and click **Register app** (you don't need Firebase Hosting here). Firebase then shows a `firebaseConfig = { ... }` block. Copy those values into [`docs/firebase-config.js`](docs/firebase-config.js).

> Those config values are not passwords. Every Firebase web app includes them, and your data is protected by the rules from step 5. It's fine for them to be in a public repository.

### 2. Put the app online

**Option A: GitHub Pages (simplest)**

1. Make sure the code, including your edited `docs/firebase-config.js`, is on the `main` branch.
2. On GitHub, go to the repository's **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, then choose **main** and **/docs**, and click **Save**.
4. After a minute your app is live at `https://<your-github-username>.github.io/<repo-name>/`.
5. Back in Firebase, go to **Authentication → Settings → Authorized domains → Add domain** and add `<your-github-username>.github.io`.

**Option B: Firebase Hosting** (needs Node.js on a computer)

```bash
npx firebase-tools login
npx firebase-tools use --add          # pick your project
npx firebase-tools deploy --only hosting,firestore   # uploads docs/ and the security rules
```
Your app is then at `https://<project-id>.web.app`.

### 3. Install it on both phones

- **iPhone:** open the link in **Safari**, tap the **Share** button, then **Add to Home Screen**.
- **Android:** open the link in **Chrome**, tap **⋮**, then **Install app** (or **Add to Home screen**).

### 4. Connect your accounts

1. **You:** open the app, tap **Create account**, then **Start a new shared space** (for example "Our Home").
2. Tap **Settings** (top right), then **Share invite link**, and send the link to your partner.
3. **Your partner:** opens the link, creates an account and taps **Join**.

That's it. You're now looking at the same tasks, lists, notes and calendar.

---

## Notifications and sounds

Tap **Settings** (top right). Under **Notifications**:

- **Turn on notifications**: do this on each phone. On iPhone, open the app from the Home Screen icon first (iOS 16.4 or newer).
- **Play a sound**: switch the app's chime on or off.
- **Test notification and sound**: plays the reminder chime and shows a test notification, so you can check everything works.

You get an alert when:

- **a reminder is due.** You hear a rising three-note bell. A reminder assigned to one person only goes off on that person's phone.
- **your partner adds something**: a task, reminder, event, list or note, or items on a list. You hear a softer two-note chime. If they add several things to a list in a row, you get one notification that updates and rings once.
- **you open the app after your partner added things while it was closed.** You see a short "While you were away…" message.

The app icon shows a red **badge** with the number of tasks due today or overdue (for you, or for either of you). Until notifications are on, the Today screen shows a **Turn on notifications** banner. Once you tap **Allow**, Together appears in your iPhone's **Settings → Notifications** with Banners, Sounds and Badges, like any other app.

The chime (about 2–3 seconds) plays while the app is on screen, **even with the phone on silent**: on iPhone this needs iOS 17 or newer, and on Android it uses the media volume. Android phones also vibrate. When the app isn't on screen, the phone shows a normal notification with its own notification sound. Web apps can't choose a custom sound for those, and they can't ring through silent mode or Do Not Disturb, which only Apple- and Google-approved apps can do.

To feel notifications while on silent:

- **iPhone:** Settings → Sounds & Haptics → Haptics → **Always Play**. iPhones don't let web apps vibrate by themselves, so this is how you feel the buzz.
- **Android:** turn on vibration for Together's notifications (press and hold the app icon → App info → Notifications), or use Vibrate mode instead of Silent.

### Alerts when the app is fully closed (optional, recommended)

Without this step, alerts only reach a phone while the app is open or was used recently. iPhones pause web apps soon after you leave them, so on iPhone you will mostly miss alerts. This step adds a small server program (in [`functions/`](functions/)) that sends a push notification to the other phone whenever something is added or a reminder is due.

It needs Firebase's **Blaze (pay as you go)** plan. Google asks for a card, but two people's use stays well inside the free allowance, so the bill should be £0. You can set a budget alert of £1 to be sure.

1. **Upgrade:** in the Firebase console, click **Upgrade** (bottom left) and choose **Blaze**. Optionally add a budget alert.
2. **Get a Web Push key:** go to the gear icon → **Project settings** → **Cloud Messaging**. Under **Web configuration → Web Push certificates**, click **Generate key pair**. Copy the long key into `vapidKey` in [`docs/firebase-config.js`](docs/firebase-config.js).
3. **Check the region:** open **Firestore Database** and note its location. If it isn't `nam5` or `us-central1`, change `REGION` at the top of [`functions/index.js`](functions/index.js) (for `eur3` use `europe-west1`; for a single region like `europe-west2`, use that same name).
4. **Deploy** using Google Cloud Shell, a free terminal in your browser (a laptop or tablet is easiest). Go to <https://shell.cloud.google.com>, sign in with the same Google account as Firebase, and paste these lines one at a time (replace `YOUR-PROJECT-ID`, e.g. `together-f1fae`):
   ```bash
   git clone https://github.com/baltazarrj05/Robby-PHP.git && cd Robby-PHP
   (cd functions && npm install)
   npx firebase-tools login --no-localhost
   npx firebase-tools deploy --only functions,firestore --project YOUR-PROJECT-ID
   ```
   If it asks how many days to keep container images, press Enter (keeps 1 day, so storage stays free). If the first deploy fails with a permissions message, wait 5 minutes and run the last line again. Google sets up permissions on first use. Later updates are `cd Robby-PHP && git pull` and then the last line again.
5. **Publish the app** with the new `firebase-config.js` (push it to `main` for GitHub Pages).
6. **On each phone:** open the app, then **Settings**. It should say "They arrive even when the app is closed." If it doesn't, tap **Turn on notifications** again.

## Encore music app

This repository also holds **Encore**, a separate music player in [`docs/music/`](docs/music/): your own FLAC/WAV/MP3 library at full quality, offline, plus free lossless music from the Internet Archive, and Spotify / YouTube Music links played through their official players. Once GitHub Pages is on, it's at `https://<your-github-username>.github.io/<repo-name>/music/`. See [`docs/music/README.md`](docs/music/README.md).

## Files

| File | What it does |
| --- | --- |
| `docs/index.html` | The page that loads the app |
| `docs/app.js` | All screens and features |
| `docs/fb.js` | Talks to Firebase (sign-in, database, live sync) |
| `docs/firebase-config.js` | **Your** Firebase project settings |
| `docs/styles.css` | Look and feel (light and dark) |
| `docs/sw.js` | Lets the app open instantly and work offline |
| `docs/manifest.webmanifest`, `docs/icons/` | App name and home-screen icon |
| `firestore.rules` | Who can read and write what |
| `firebase.json` | Settings for Firebase deploys (hosting, rules, functions) |
| `firestore.indexes.json` | A database index the reminder sender needs |
| `functions/index.js` | Server program that sends push notifications while the app is closed |

To update the app after changing a file in `docs/`, also change `CACHE = 'together-v7'` in `docs/sw.js` (to `v8`, `v9`, …) so phones pick up the new version.
