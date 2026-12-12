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
npx firebase-tools deploy             # uploads docs/ and the security rules
```
Your app is then at `https://<project-id>.web.app`.

### 3. Install it on both phones

- **iPhone:** open the link in **Safari**, tap the **Share** button, then **Add to Home Screen**.
- **Android:** open the link in **Chrome**, tap **⋮**, then **Install app** (or **Add to Home screen**).

### 4. Connect your accounts

1. **You:** open the app, tap **Create account**, then **Start a new shared space** (for example "Our Home").
2. Tap the **people icon** (top right), then **Share invite link**, and send the link to your partner.
3. **Your partner:** opens the link, creates an account and taps **Join**.

That's it. You're now looking at the same tasks, lists, notes and calendar.

---

## About reminders

The app shows a reminder (as a notification, if you allowed notifications, plus a banner inside the app) when it's due, **while the app is open or running in the background**. A reminder assigned to one person only goes off on that person's phone.

If the app is fully closed, the reminder shows the next time you open it, as long as that's within 12 hours. Reminders that arrive while the app is completely closed would need Firebase Cloud Functions, which requires Firebase's pay-as-you-go plan. That could be added later.

On iPhone, notifications only work after you've added the app to your home screen (iOS 16.4 or newer). Then turn them on with the people icon → **Turn on notifications**.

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
| `firebase.json` | Settings for Option B (Firebase Hosting) |

To update the app after changing a file in `docs/`, also change `CACHE = 'together-v1'` in `docs/sw.js` (to `v2`, `v3`, …) so phones pick up the new version.
