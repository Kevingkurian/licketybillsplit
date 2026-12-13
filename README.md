# LicketyBillSplit

Android app (Capacitor + plain HTML/JS) based on `original_main.py`.

**Home menu:** Split a Bill, History, Saved People.

- **Split a Bill:** you're asked to photograph the receipt first. Add people from the Saved list beside the bill (most recently used first), or type a new name and you'll be offered to save them. Tap names on each item to share plates. Each person's tip starts at their saved preference but can be changed for this bill without changing the saved preference. Tax can be a $ amount or a %, split in proportion to each person's subtotal. "Save bill" stores it in History.
- **History:** saved bills with date, time, receipt photo, and who owes what. Bills can be shared or deleted.
- **Saved People:** add or remove people and set their usual tip %.
- **Math:** values stay unrounded until the end. Each person's total (items + tax + tip) is rounded once, the same way the original script does it.
- **Storage:** everything stays on the device (IndexedDB). Receipt photos are resized to at most 1600px.

## Try it in a browser
    npm install
    npm run serve        # http://localhost:8080
    npm test             # tests for the split logic

## Part 1: Test the app in Android Studio (nothing installed yet)

### 1. Install the tools
1. **Node.js (LTS):** download from https://nodejs.org and run the installer. Check it with `node -v` and `npm -v` in a terminal.
2. **Git:** https://git-scm.com/downloads (macOS: running `git` in Terminal offers to install it).
3. **Android Studio:** download from https://developer.android.com/studio, install, and open it. Accept the defaults in the setup wizard. It installs the Android SDK and a bundled JDK 21 for you.
4. In Android Studio, open **Settings/Preferences > Languages & Frameworks > Android SDK**. On the *SDK Platforms* tab, tick **Android 17 (API 37)** (the project's `compileSdk`). On the *SDK Tools* tab, tick **Android SDK Build-Tools**, **Android SDK Platform-Tools** and **Android Emulator**. Click Apply.

### 2. Get the code and build the web part
    git clone https://github.com/Kevingkurian/licketybillsplit.git
    cd licketybillsplit
    npm install
    npm test             # optional: checks the split math
    npx cap sync android # copies www/ into the Android project

If the sync or build later complains about the JDK, set `JAVA_HOME` to Android Studio's bundled JDK:
- macOS: `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`
- Windows: `Android Studio\jbr` inside its install folder.

### 3. Open the project in Android Studio
1. Run `npm run open`, or in Android Studio choose **File > Open** and pick the `android` folder inside the repo (not the repo root).
2. Wait for "Gradle sync" at the bottom to finish. The first sync downloads a lot and can take several minutes. If it asks to install a missing SDK or "Update Gradle", accept.

### 4. Run it
**On an emulator**
1. **Tools > Device Manager > Create Device**. Pick a phone (e.g. Pixel 8), pick a system image (download one if prompted), and Finish.
2. Choose that device in the toolbar dropdown and press the green **Run** button. The app launches as "LicketyBillSplit".
3. The emulator's camera shows a fake scene. To test receipt photos use the emulator's **Extended controls (...) > Camera**, or pick a photo from the gallery.

**On a real phone**
1. On the phone: **Settings > About phone**, tap **Build number** 7 times to enable Developer options.
2. **Settings > System > Developer options**, turn on **USB debugging**.
3. Plug it into the computer with a USB cable and accept the "Allow USB debugging" prompt on the phone.
4. Pick the phone in the Android Studio device dropdown and press **Run**. Grant the camera permission when asked.

**Without Android Studio's UI (command line)**

    npm run apk          # -> android/app/build/outputs/apk/debug/app-debug.apk

You can copy that APK to a phone and install it.

### 5. After changing the code
Edits in `www/` need `npm run sync`, then press Run again. To debug the web view while the app is running, open `chrome://inspect` in desktop Chrome and click *inspect* under your device.

## Part 2: Release on the Google Play Store

### 1. Before you start
- **Developer account:** register at https://play.google.com/console/signup. It is a one-time US$25 fee and needs identity verification, which can take days. Personal accounts created after Nov 2023 must also run a **closed test with at least 12 testers for 14 days** before they can apply for production access. Start this early.
- **Package name:** `applicationId` in `android/app/build.gradle` (currently `com.billsplitter.app`) can never change after your first upload. If you want something more unique, such as `com.yourname.licketybillsplit`, change it now in `android/app/build.gradle` and `appId` in `capacitor.config.json`, then run `npx cap sync android`. Also rename the package in `android/app/src/main/java/...` if Android Studio flags it.
- **App icon:** the default is the Capacitor logo. In Android Studio, right-click `app/src/main/res` > **New > Image Asset**, choose your icon, and Finish.
- **Privacy policy:** Play requires a public URL. The app stores everything on the device and has no server, but it uses the camera, so say that. A free GitHub Pages page works.

### 2. Bump the version for each release
In `android/app/build.gradle`, raise `versionCode` by 1 on every upload (1, 2, 3, ...). `versionName` is the label users see (e.g. "1.0").

### 3. Create your signing key (once)
In Android Studio: **Build > Generate Signed App Bundle / APK > Android App Bundle > Next > Create new...**
- Choose a location outside the repo, set passwords, alias `licketybillsplit`, validity 25+ years, and fill in your name.
- **Back up the keystore file and passwords somewhere safe** (password manager plus a second copy). If you lose it you cannot update the app under the same key.
- Never commit it. `.gitignore` already excludes `*.jks`, `*.keystore` and `keystore.properties`.

Play App Signing is enabled by default when you upload, so Google holds the final signing key and yours is the upload key. That makes a lost upload key recoverable through Play support.

### 4. Build the release bundle
1. `npm run sync`
2. In Android Studio: **Build > Generate Signed App Bundle / APK > Android App Bundle > Next**.
3. Select your keystore, enter the passwords, choose the **release** build variant, and Finish.
4. The `.aab` file appears in `android/app/release/` (Android Studio shows a "locate" link).

Command-line alternative once signing is configured: `cd android && ./gradlew bundleRelease`.

Test the release build on a phone first. For a quick check, install the debug APK from Part 1. Play's internal testing track (below) tests the real `.aab`.

### 5. Create the app in Play Console
1. Open https://play.google.com/console > **Create app**. Set the name "LicketyBillSplit", default language, **App**, **Free**, and accept the declarations.
2. Complete the **Dashboard "Set up your app"** checklist:
   - **Privacy policy** URL.
   - **App access:** all functionality available without login.
   - **Ads:** No.
   - **Content rating:** fill in the questionnaire (a utility app with no violence or user-generated content rates as everyone).
   - **Target audience:** 18+ is simplest.
   - **Data safety:** the app collects no data and sends nothing off-device. Photos stay on the phone. Answer accordingly. Sharing a bill is user-initiated through the system share sheet.
   - **Government / financial features / health:** answer No. This app only calculates; it does not move money.
3. **Store listing:** short description (80 characters), full description, app icon (512x512 PNG), feature graphic (1024x500), and at least 2 phone screenshots. Take screenshots from the emulator with the camera icon in its side toolbar.

### 6. Upload and test
1. **Testing > Internal testing > Create new release**. Upload the `.aab`, add release notes, Save, then Review and **Start rollout**.
2. Add testers' Google email addresses under the **Testers** tab and share the opt-in link. Install and try the app from Play.
3. If your account is subject to the 12-testers rule, use **Closed testing** instead, with 12+ testers opted in for 14 continuous days.

### 7. Go to production
1. **Production > Create new release**, select the tested bundle (or upload the same `.aab`), add release notes.
2. Choose countries, then **Review release > Start rollout to Production**.
3. Google reviews the app, usually from a few hours to several days. You get an email when it is live.

### 8. Publishing updates
Make your changes, `npm run sync`, increase `versionCode`, build a new signed bundle with the same keystore, and upload it to a new release.

## Quick reference

| Task | Command |
| --- | --- |
| Run in browser | `npm run serve` |
| Run tests | `npm test` |
| Copy web files to Android | `npm run sync` |
| Open in Android Studio | `npm run open` |
| Debug APK | `npm run apk` |
