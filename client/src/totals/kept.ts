// What the totals keep of themselves for the next visit, per lens, while the page lasts: the
// twelve months shown, by their last, and the month read on its own, if one is.
import { addMonths } from "./months.ts";
import type { Month } from "./months.ts";

export type TotalsKept = { end: Month; month: Month | null };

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
  const { end, month } = value as Record<string, unknown>;
  if (!isMonth(end) || !(month === null || isMonth(month))) return null;
  if (end > latest || (month !== null && month > addMonths(latest, 1))) return null;
  if (earliest !== null && (end < earliest || (month !== null && month < earliest))) return null;
  return { end, month };
};
