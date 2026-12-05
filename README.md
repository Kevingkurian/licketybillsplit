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

## Build the Android app
Requirements: JDK 21 and Android Studio (which includes the Android SDK).

    npm install
    npm run open         # opens android/ in Android Studio, then press Run
    # or, from the command line:
    npm run apk          # -> android/app/build/outputs/apk/debug/app-debug.apk

After editing anything in `www/`, run `npm run sync`.
For the Play Store, use Android Studio > Build > Generate Signed App Bundle.
