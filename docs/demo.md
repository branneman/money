# The demo film

A short, silent film of the app at the top of the README: a person catching up on a year of history, over the synthetic fixtures. It is recorded by a script, so a change to the interface is in the film after the next recording, with no screen recorder and no hand on a mouse.

> **Status.** First version, 2026-12-14: the film shows categorising. Looking back is built but not in the film, and pots and the plan are not built yet ([architecture.md](architecture.md)).

## Who it is for

People the household tells about Money, who may want it too: friends first, shown it without anyone's real login or real numbers. So the film:

- **Shows what a person would do, at a person's pace.** A pointer moves, clicks and types. Within a scene nothing is sped up; only the login happens off camera.
- **Leads with what Money does that a bank's app does not.** One choice makes a rule that categorises 97 transactions, and the count drops from 570 to 473.
- **Carries its own words.** It has no sound, and a README plays it muted. A caption at the foot of the page, in Money's voice ([visual-design.md](visual-design.md)), says what each scene shows. `story.test.ts` holds the captions to the same voice rules as `copy.ts`.
- **Shows invented data only.** It runs over `fixtures/archive/` and `fixtures/app-data/`, never a real archive.

## What it shows

About 45 seconds, at 1024 by 640 CSS pixels, in the light theme:

1. A title card: the mark and "A household's own bank history, categorised by rules it writes."
2. The inbox in Mila's own view, then the switch to the shared one: each person sees their own accounts and the ones they share.
3. "Most from one counterparty", a category chosen for the first card, the count of what the rule would take, and Always. The count in the menu drops.
4. The transactions: a search typed for one shop, then grouped by month, each month's total in its header.
5. One transaction opened: where the money went, and why it has its category.
6. The rules, on Common, sorted by category, in plain words and with how many each takes: the pointer goes to the new one, among its category's rules.
7. The categories, with this year's totals.
8. A closing card: "No notifications. No red and no green." and what comes next: pots and a plan for the year.

The storyboard is `scripts/demo/story.ts`: each scene is a caption and what the hand does under it, found by what a person sees (a button's words, a field's label), so a change of layout does not break it, and a change of words fails loudly, naming what it could not find.

## How it is recorded

`npm run demo` runs `scripts/demo/record.ts`, which writes `tmp/demo/out/money.mp4` and `tmp/demo/out/money.gif` (`--out <dir>` for elsewhere). It needs Chrome or Chromium, found in the usual places or named by `CHROME_PATH`, and `ffmpeg` on the `PATH`. Neither is a dependency of the project.

- **The real app, as `npm run dev` runs it, but fresh.** The client's production build and the real server, over the fixtures, with a new copy of `fixtures/app-data/` under `tmp/demo/` on every run, so the film starts from the same inbox every time. The server gets only its own variables, as in development.
- **Chrome, driven over the DevTools protocol, without a library.** `scripts/demo/cdp.ts` is a client of a few dozen lines over the `WebSocket` that Node ships. A browser-automation library would be a development dependency for one script, so there is none.
- **The clock is pinned** to `MORNING_AFTER` from `fixtures/household.ts`, the morning after the fixtures' last night (7 Oct 2026), the same instant `npm run dev` pins its client to, so dates and "this year" read the same on every run. The time zone is `Europe/Amsterdam`, the locale `en-GB`, and reduced motion is on.
- **Logged in before the camera rolls**, as Mila: the film opens on the first screen, not on a form.
- **Drawn on the page itself.** Chrome's headless screenshots have no pointer, so `scripts/demo/page.js` draws one, with a ring for a press, and the caption and the title cards, in a layer over the page. The layer is a popover, so it stays above a sheet's `<dialog>`. It is inline-styled DOM, which the app's Content Security Policy refuses, so the recording turns that policy off for its own tab, and only there.
- **A native select is chosen through the page.** Its list is drawn by the system, outside the screenshot, so the hand presses the select and the option is set as a person's choice would set it, with the change event React listens for.
- **Film time is not wall time.** A frame is taken when the story asks, and held as long as the story says. A frame that shows exactly what the last one did holds that one longer. So the film's pace does not depend on the machine, and a still screen costs one image. Runs can still differ by a frame or two where a frame is taken while the page is still drawing a change.
- **Encoded twice by ffmpeg** (`scripts/demo/film.ts`): an MP4 at 2048 by 1280 and 30 frames a second, H.264 with no audio, and a GIF at 1024 by 640 and 12.5 frames a second, 128 colours, no dithering. 12.5 is 8 hundredths of a second a frame, and a GIF counts time in hundredths, so the GIF keeps the film's length. Both are cut at the film's length.

## Why a GIF in the README

GitHub plays a video inline only when it is uploaded through its web editor, by hand, and then only after a click. An image in the repository plays as the page opens, loops, and changes with a commit. The app is flat, warm grey and almost still, which a GIF holds in about 2.5 MB. The MP4 is for sending to a person, where a GIF would be large and soft.

## Where it is published

`.github/workflows/demo.yml` records the film on a push to `main` that changes `client/`, `fixtures/` or `scripts/demo/`, and by hand from the Actions tab. It pushes the GIF and the MP4 as the only commit on the branch `demo`, replacing the last one, and the README shows the GIF from there:

- **No commit on `main` per recording**, so `main` stays the record of the work, and a recording does not build and publish a new image.
- **No pile of old films** in the history: the branch has one commit, with no parent.
- **The image is untouched.** Chrome and ffmpeg are the runner's, and `.dockerignore` keeps `scripts/` out.

`ci.yml` ignores the branch, which holds no code. A run that cannot find something on the page fails, and the README keeps the last film until the story is fixed.

## Changing it

- **A new scene** is a few lines in `story.ts`: a caption in `CAPTIONS`, then `click`, `choose`, `type`, `moveTo`, `scrollTo` and `hold`. A caption fits on one line, 70 characters at most.
- **A changed label** in `copy.ts` that the story names is changed in `story.ts` too. The recording names the target it could not find.
- **Check a change** with `npm run demo` and by watching `tmp/demo/out/money.mp4` through, before pushing.

Later, if they earn their place: a dark-theme film for readers whose GitHub is dark (a `<picture>` with `prefers-color-scheme` can choose between the two), and a phone-sized one for the Android app.
