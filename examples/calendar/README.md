# Calendar

A read-only list of the events of one day, from the phone's own calendar through `expo-calendar`.

The app asks for calendar access when you open it. No other example and not the starter template ask for it.

`calendar.js` finds the start and end of the day in the phone's time zone, so a day of 23 or 25 hours ends at the next midnight. `src/main.blood` shows the screen.

## Run the tests

From the repository root, with dependencies installed:

```sh
node packages/blood-native/bin/blood-native.mjs test --project examples/calendar
node --expose-gc --test packages/blood-native/tests/calendar.test.mts
```

The first tests the screen with simulated replies. The second runs `calendar.js` with made up events in the shapes iOS and Android report, and with a calendar that denies access.

## Run on a phone

Install workspace dependencies once from the repository root:

```sh
npm install
```

Then start the example from its own folder:

```sh
cd examples/calendar
npx expo start
```

Open the project in Expo Go, or use a development build. It was tried in Expo Go on an Android 16 emulator, not on iOS and not on a real phone.

## What to know

- The app only reads. Android still declares `WRITE_CALENDAR` next to `READ_CALENDAR`, because `expo-calendar` refuses to read without both.
- Android only returns events that lie fully inside the range asked for, so `calendar.js` asks for 31 days on each side. A longer event can be missed there.
- The browser preview has no calendar and says that it couldn't read one.
