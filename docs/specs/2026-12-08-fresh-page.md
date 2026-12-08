# A page that stays open stays fresh

## Why

The client loads its code once and asks for `GET /api/data` once, and then holds both for as long as the page lives. In a browser that is fixed by reloading. The Android app has no way to reload, and it keeps its page alive in the background for days. So after a release the other person keeps running the old client until the app is closed by hand, and a page opened yesterday shows yesterday's transactions the next morning, though the nightly sync has brought new ones.

## Goals

- **A release reaches an open page by itself**, with no one telling anyone to reload or force-stop the app.
- **Last night's transactions reach an open page by itself.**
- **Nothing typed is lost**, and the page never reloads under someone who is using it.

## Non-goals

- Data that arrives during the day, such as an import: it is seen the next day, or after a reload by hand.
- A server change, or a change to the Android app.
- Saying "a new version is ready" on screen: the change is taken quietly, when the screen changes anyway.

## Approaches

- **The browser works it out alone (chosen).** It asks for `index.html` again and compares the assets it names with the ones the running page loaded; data counts as stale by the clock. No server change, simple to test; misses data that arrives during the day.
- **The server says what changed.** A new `/api/` answer with the client's build and a stamp of the person's data: exact, picks up an import at noon, but a new endpoint and its tests for a case the household does not have. Not chosen.
- **`/version`'s revision.** Already there, but it changes on every push, the server's and Android's included, so it would reload for nothing. Not chosen.

## Design

- **A release is a change in the assets.** Every asset is named for its content (`/assets/main-HOPOAGA3.js`) and `index.html` is served `no-cache`, so new HTML names new files and the browser has to fetch them. The client compares every `/assets/…` path `index.html` names, the stylesheet, boot script, font and icon included, not the script alone, so a change to the stylesheet alone counts too. A push that changes no asset changes nothing here.
- **When it asks:** when the page comes back into view, and every 15 minutes while it is in view. It asks for `/` with `cache: "no-store"`. A failed ask (offline, an error status) learns nothing, and the next one asks again.
- **Data is stale once a data day has passed.** A data day starts at 06:00 on the device's clock, after the nightly sync: data loaded before the most recent 06:00 is stale.
- **On a change of screen**, from the menu, a link to another screen, or back or forward to another screen, the address is loaded in full when a release has been seen or the data is stale. Back that closes a sheet or the menu stays on the screen and never reloads.
- **On coming back into view**, stale data reloads the page at once, unless a sheet or the menu is open; then it waits for the next change of screen. A release alone never reloads on coming back: it waits for the next change of screen.
- **`npm run dev`:** a rebuild of the client is a release, so the page takes it at the next change of screen.

## What's left to the builder

Where the code lives, the names, and how the app holds what it has seen.

## What moved

- **The back-forward cache.** After a screen is loaded as a new page, back goes to an entry of the page before it. Chromium in tests loaded that address afresh, but a browser that keeps the old page in its back-forward cache would show it as it was, old code and all. So a page shown again from that cache (`pageshow` with `persisted`) is loaded again when it had fallen behind, and otherwise asks whether there has been a release. Written into [app.md](../app.md).
- Checked in `npm run dev`: a change to a CSS module's file changed the script's name as well as the stylesheet's, since the class names are in the script. Comparing every asset stays, as it costs nothing and does not depend on that.
- **The final review** found the running page read its assets from `<head>` alone, while the main script is in `<body>`, so the first check reported a release and every change of screen after it was a full load. The page is now read whole, and only `<script>` and `<link>` elements count, on both sides. It also added three holds the design did not name: a change of screen while a save is on its way stays in the page, since a new page would cut the save off; coming back to stale data waits while focus is in a text field or a save is on its way, as it does for an open sheet; and data loaded later than now, by a clock since put back, is stale.
