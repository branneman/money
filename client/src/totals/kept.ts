// What the totals keep of themselves for the next visit, per lens, while the page lasts: the
// twelve months shown, by their last, the month read on its own, if one is, and whether
// one-offs are left out. And the steps either view can take.
import { addMonths, spanEnding } from "./months.ts";
import type { Month } from "./months.ts";
import type { Row } from "../transactions/query.ts";

// How many months the span shows, and steps by.
export const SPAN = 12;

export type TotalsKept = { end: Month; month: Month | null; leaveOut: boolean };

export const totalsKey = (lensKey: string): string => `money.totals.${lensKey}`;

const isMonth = (value: unknown): value is Month =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

// What was kept, if the screen could still show it: the span ending no later than the last
// complete month, the month no later than the current one, and neither before the lens's
// earliest. Anything else is left unused, and the screen opens afresh.
export const totalsKeptOf = (
  value: unknown,
  latest: Month,
  earliest: Month | null,
): TotalsKept | null => {
  if (typeof value !== "object" || value === null) return null;
  const { end, month, leaveOut } = value as Record<string, unknown>;
  if (typeof leaveOut !== "boolean") return null;
  if (!isMonth(end) || !(month === null || isMonth(month))) return null;
  if (end > latest || (month !== null && month > addMonths(latest, 1))) return null;
  if (earliest !== null && (end < earliest || (month !== null && month < earliest))) return null;
  return { end, month, leaveOut };
};

// The switch in force: on, and the lens has a one-off to leave out. With none, it shows
// nothing and leaves nothing out.
export const leavesOutOneOffs = (on: boolean, rows: readonly Row[]): boolean =>
  on && rows.some((row) => row.oneOff !== null);

// The span's last month after a step of `by` months, never past the last complete month: a
// span kept before a month ended steps to the latest, not past it.
export const steppedEnd = (end: Month, by: number, latest: Month): Month => {
  const next = addMonths(end, by);
  return next > latest ? latest : next;
};

// The months the average counts: always the latest twelve for one month, so the two views
// never disagree, and the span's own twelve otherwise.
export const averagedFor = (oneMonth: boolean, end: Month, latest: Month): Month[] =>
  spanEnding(oneMonth ? latest : end, SPAN);

// Which way the span can step: Earlier until it holds the lens's earliest month, Later until
// it is the latest.
export const spanSteps = (
  end: Month,
  latest: Month,
  earliest: Month | null,
): { earlier: boolean; later: boolean } => ({
  earlier: earliest !== null && spanEnding(end, SPAN)[0] > earliest,
  later: earliest !== null && end < latest,
});

// Whether a month's header opens it on its own: only within the lens's history, as a month
// before it has nothing to read and could not be kept.
export const monthOpens = (month: Month, earliest: Month | null): boolean =>
  earliest !== null && month >= earliest;

// Which way one month can step: back to the lens's earliest month, on to the current one.
export const monthSteps = (
  month: Month,
  latest: Month,
  earliest: Month | null,
): { previous: boolean; next: boolean } => ({
  previous: earliest !== null && month > earliest,
  next: month < addMonths(latest, 1),
});

// The month one month opens on: the one kept, or else the last complete month, unless the
// lens's history starts after it, in the current month.
export const openingMonth = (kept: Month | null, latest: Month, earliest: Month | null): Month =>
  kept ?? (earliest !== null && earliest > latest ? addMonths(latest, 1) : latest);
