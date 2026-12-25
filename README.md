# Personal Finance Tracker

One project, two versions:

| Version | Where data lives | Needs internet / server? |
|---|---|---|
| **Android app (APK)** | SQLite database inside the phone | **No.** Works fully offline. |
| **Windows app (EXE)** | SQLite file in `%APPDATA%\Finance Tracker\` | **No.** Works fully offline. |
| Web version (optional) | SQLite file on the Express backend | Yes, needs the backend running |

The APK has no server inside. The few things the Express backend did (list, add, delete, validate, filter) were moved
into `frontend/src/data/`, where they run against the phone's own SQLite database through the
[`@capacitor-community/sqlite`](https://github.com/capacitor-community/sqlite) plugin.
The screen looks and works the same as before.

```
frontend/src/App.tsx            the screen (unchanged look)
frontend/src/services/api.ts    picks: phone database (Android) or Express (web)
frontend/src/data/              schema + all rules (same messages and checks as the backend)
backend/                        Express server, only for the web version
android/                        Android project (Capacitor)
capacitor.config.json           app name, package id, plugin settings
tests/parity.test.ts            proves the phone logic answers exactly like Express
```

App name: **Finance Tracker** - Package ID: `com.dharshanc31.financetracker` - Version: `1.0.0` (code 1)

---

## Easiest way to get the APK (no Android Studio needed)

GitHub builds it for you.

1. Push this project to GitHub (files at the repo root, not inside a zip).
2. Open the repo on GitHub, tab **Actions**, workflow **Build Android APK**.
   It runs by itself on every push. You can also click **Run workflow**.
3. When it is green, open the run and download **app-debug-apk** at the bottom. Unzip it. Inside is `app-debug.apk`.
4. Install it on your phone (see "Install on your phone").

The workflow also runs the tests and prints the permissions inside the APK.

---

## Build it yourself

You need: **Node 22+**, **JDK 21**, **Android Studio** (it installs the Android SDK).

### Development

```bash
npm run install:all     # installs root + frontend packages
npm run build           # builds the web app for Android
npx cap sync android    # copies it into the Android project
npx cap open android    # opens Android Studio
```

`npm run sync` does the build and the sync in one step. **Always run it after you change anything in `frontend/`.**
In Android Studio press the green Run button to start the app on an emulator or a phone.

### Build the APK

**Debug APK** (installs right away, best for yourself and friends):

```bash
npm run apk:debug
```

File: `android/app/build/outputs/apk/debug/app-debug.apk`

**Release APK** (signed, for sharing publicly). Android refuses unsigned APKs, so you need a key once:

```bash
keytool -genkey -v -keystore android/release.jks -alias financetracker -keyalg RSA -keysize 2048 -validity 10000
```

Create `android/keystore.properties` (this file is git-ignored, never share it):

```properties
storeFile=release.jks
storePassword=YOUR_PASSWORD
keyAlias=financetracker
keyPassword=YOUR_PASSWORD
```

Then:

```bash
npm run apk:release
```

File: `android/app/build/outputs/apk/release/app-release.apk`

**Back the key up.** If you lose it you can never publish an update to the same app.

### Android Studio instead of the terminal

`Build` menu > `Generate Signed Bundle / APK` > choose APK (or Android App Bundle) > pick your key > `release`.
Same output folders as above.

### AAB for Google Play

Google Play wants an `.aab` file, not an APK:

```bash
npm run aab:release
```

File: `android/app/build/outputs/bundle/release/app-release.aab`

### GitHub builds the signed files too

In GitHub: `Settings > Secrets and variables > Actions`, add
`ANDROID_KEYSTORE_BASE64` (the output of `base64 -w0 android/release.jks`), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. The workflow then also produces `release-apk-and-aab`.

### Publishing an update

Open `android/app/build.gradle`, raise `versionCode` by 1 (and change `versionName`), build again.
Installing the new APK over the old one **keeps the user's data**.

---

## Install on your phone

1. Copy `app-debug.apk` (or `app-release.apk`) to the phone: USB cable, Google Drive, WhatsApp to yourself, email.
2. On the phone, tap the file.
3. Android asks to allow installs from this source (Chrome, Files, ...). Allow it for that app.
4. Tap **Install**, then **Open**.

---

## Where is my data?

In a SQLite database in the app's private storage (`/data/data/com.dharshanc31.financetracker/databases/`).
Other apps cannot read it, and it is not exposed through any server.

- It survives closing the app, killing the app, restarting the phone, and installing updates.
- **Uninstalling the app deletes it.**
- On start the app only creates tables that are missing. It never deletes or resets data.

---

## Windows app (EXE)

Electron app. Same screen, same rules. The window cannot touch the database directly: it can only call 4 fixed
functions (list categories, list / add / delete transactions) through a small secure bridge. The main process
runs the same `repository.ts` as the other versions on a real SQLite file (Node's built-in `node:sqlite`, so no native add-ons).

```
desktop/src/main.ts       window, database, the 4 IPC handlers, security settings
desktop/src/preload.ts    the bridge (contextIsolation on, nodeIntegration off, sandbox on)
desktop/electron-builder.yml   installer + portable settings
desktop/tests/e2e.mjs     starts the real app and clicks through it (17 checks)
frontend/src/services/desktopApi.ts   screen side of the bridge
```

### Easiest: let GitHub build the EXE

Push to GitHub. In **Actions**, workflow **Build Windows app**, wait until green, then download
**windows-installer** (`Finance-Tracker-Setup.exe`) and **windows-portable** (`Finance-Tracker.exe`) at the bottom of the run.
The workflow first tests the app, then builds on a real Windows machine and launches the finished `.exe` to run the same checks.

### Build it yourself (on Windows 10/11)

Needs Node 22+.

```bash
npm --prefix frontend install
npm --prefix desktop install
npm run desktop          # open the app in development
npm run desktop:dist     # build the installer + portable
```

Files appear in `desktop/release/`:
`Finance-Tracker-Setup.exe` (installer) and `Finance-Tracker.exe` (portable, no install).
Test without building: `npm run desktop:test` (Linux needs `xvfb-run`).

### Install

1. Double-click `Finance-Tracker-Setup.exe`.
2. **Windows SmartScreen** may say "Windows protected your PC" because the file is not code-signed.
   Click **More info**, then **Run anyway**. (Signing needs a paid certificate.)
3. Choose the folder, Install. A Start Menu shortcut and a Desktop shortcut are created (delete the desktop one if you do not want it).
4. Uninstall: Windows Settings > Apps > Finance Tracker.

### Your data

`%APPDATA%\Finance Tracker\finance-tracker.db` (paste that into Explorer's address bar).

- Survives restarts, updates and re-installs. Uninstalling keeps it.
- To update: run the new installer over the old one.
- The installed app and the portable app share the same data file.
- To start fresh or back up: close the app, then delete or copy that file.
- It is separate from the Android and browser-preview data. Nothing syncs.

---

## HTML preview (one file, no backend, no Android)

```bash
cd frontend && npm run build:preview
```

Creates `frontend/dist/index.html`: the real app with JS and CSS inlined. Open it in any browser or upload it anywhere.
Data is saved in the browser's `localStorage` (so it stays after reload, but is separate from the phone's data).
Code: `frontend/src/data/browserRepository.ts` (same rules as `repository.ts`, covered by `npm test`).

## Web version (optional)

```bash
# terminal 1                                   # terminal 2
cd backend && cp .env.example .env             cd frontend && cp .env.example .env
npm install && npm run dev                     npm install && npm run dev
```

Open http://localhost:5173. To test the phone database logic in a normal browser (no backend):
`cd frontend && npm run dev:local`.

Deploying the web version: host `backend/` (Render/Railway/Fly, needs a persistent disk for `DATABASE_PATH`,
set `CORS_ORIGIN`) and `frontend/` (Vercel/Netlify, set `VITE_API_BASE_URL` before building). The APK does not need any of this.

## Tests

```bash
npm install && npm --prefix backend install && npm test
```

Starts the real Express backend, sends 27 identical requests to it and to the phone data layer, and checks the
answers match (messages, status codes, filters, order). It also closes and reopens the database file to check nothing
is lost or duplicated after a restart.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `App not installed` | An older copy signed with a different key is installed. Uninstall it first (this deletes its data). Also never install a release APK that is unsigned. |
| `Install blocked` | Allow "Install unknown apps" for the app you opened the file from. |
| `SDK location not found` | Open the `android/` folder once in Android Studio, or set `ANDROID_HOME` to your SDK folder. |
| `Unsupported class file major version` / Java errors | Use JDK 21. Check with `java -version`. In Android Studio: Settings > Build Tools > Gradle > Gradle JDK. |
| App shows the old screen | Run `npm run sync` again, then rebuild. |
| `ERR_ELECTRON_BUILDER_CANNOT_EXECUTE` / `wine` error when building the installer on Linux or Mac | The Windows installer needs Windows (or wine). Use the GitHub workflow, or build on Windows. |
| Windows app does not start twice | By design: only one copy may run, a second launch just focuses the first. |
| White screen on phone | Plug in the phone, run `adb logcat` or in Chrome open `chrome://inspect` to see the error. |
| Red error banner in the app | The message tells what failed. If it says the database could not open, clear the app's storage in Android settings only if you accept losing data. |
| `./gradlew: Permission denied` | `chmod +x android/gradlew` |
| Build very slow the first time | Gradle downloads a lot once. Later builds are fast. |
