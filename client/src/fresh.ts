// Whether a page that stays open has fallen behind: a release the server has made since it
// loaded, or data from before the night's sync. Pure; the app asks and reloads
// (docs/app.md, "A page that stays open").

// Every asset is named for its content and index.html is served no-cache, so a release is
// exactly a change in the assets index.html names. All of them are compared, not the script
// alone: a change to the stylesheet alone is a release too.
//
// Only <script> and <link> load them. The running page is read the same way, from the whole
// document, since the main script is in <body>; React renders neither element, and a "<" in
// a page's text is serialised as "&lt;", so what the screen shows is never counted.
const LOADING_TAG = /<(?:script|link)\b[^>]*>/g;
const ASSET = /\s(?:src|href)="(\/assets\/[^"]+)"/;

export const assetsIn = (html: string): string[] => {
  const found = new Set<string>();
  for (const [tag] of html.matchAll(LOADING_TAG)) {
    const path = ASSET.exec(tag)?.[1];
    if (path !== undefined) found.add(path);
  }
  return [...found].sort();
};

// `served` is null when the server could not be asked, and an empty list means its answer
// named no assets: neither says anything about a release.
export const isNewRelease = (running: readonly string[], served: readonly string[] | null) =>
  served !== null &&
  served.length > 0 &&
  (served.length !== running.length || served.some((path, index) => path !== running[index]));

// A data day starts at 06:00 on the device's clock, after the nightly sync.
const DAY_STARTS_AT_HOUR = 6;

const latestDayStart = (now: number): number => {
  const date = new Date(now);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), DAY_STARTS_AT_HOUR);
  if (start.getTime() > now) start.setDate(start.getDate() - 1);
  return start.getTime();
};

// `loadedAt` is null before the data has loaded: nothing to be stale. Data loaded later than
// now was loaded by a clock that has since been put back; loading it again costs one load.
export const isStale = (loadedAt: number | null, now: number): boolean =>
  loadedAt !== null && (loadedAt < latestDayStart(now) || loadedAt > now);

// Coming back into view: stale data reloads at once, unless the page holds something (a
// sheet or the menu open, text being typed, a save on its way), which then waits for the
// next change of screen. A release alone waits for that too.
export const reloadsOnReturn = (loadedAt: number | null, now: number, holding: boolean) =>
  isStale(loadedAt, now) && !holding;

// A change of screen loads its address in full once the page has fallen behind, unless a
// save is on its way: a new page would cut it off.
export const loadsInFull = (
  releaseSeen: boolean,
  loadedAt: number | null,
  now: number,
  saving: boolean,
) => !saving && (releaseSeen || isStale(loadedAt, now));
