# A page that stays open stays fresh: plan

**Spec:** [docs/specs/2026-12-08-fresh-page.md](../specs/2026-12-08-fresh-page.md). Executed inline.

## Tasks

1. **`client/src/fresh.ts`, pure, test first** (`fresh.test.ts`):
   - `assetsIn(html: string): string[]`: every `src` and `href` value starting `/assets/`, sorted, once each. Tested against `renderIndexHtml` from `client/build.ts`, so it reads what the build writes: the five assets, nothing else.
   - `isNewRelease(running: readonly string[], served: readonly string[] | null): boolean`: false for null or an empty list, otherwise whether the lists differ.
   - `isStale(loadedAt: number | null, now: number): boolean`: loaded before the most recent 06:00 local; null is never stale. Cases: 05:59 and 06:00 on the same day, the day before, across a month's end, loadedAt after now.
   - `reloadsOnReturn(loadedAt, now, layerOpen)` and `loadsInFull(releaseSeen, loadedAt, now)`.
2. **`Api.servedAssets(): Promise<string[] | null>`** in `api.ts`, test first: `GET /` with `cache: "no-store"` and same-origin credentials; null on a network failure, a status that is not ok, or a body that cannot be read.
3. **Layers know whether one is open:** `anyOpen()` in `ui/layers.ts`, test first. `ui/backCloses.ts` adds `layerOpen()` and `loadScreen(url)`, which replaces an open layer's entry as `enterScreen` does, with `location.replace`, and otherwise `location.assign`.
4. **The app:** `App.tsx` records when the data loaded, checks on `visibilitychange` and every 15 minutes in view, loads the next screen in full when `loadsInFull`, reloads on a pop to another screen when `loadsInFull`, and reloads on coming back when `reloadsOnReturn`. Checked by hand in `npm run dev` with the browser: a rebuild, then a menu click, loads the page; a sheet's back does not.
5. **Docs:** `docs/app.md` (the client section), `docs/android.md` ("next launch"), and the spec's closing section.
