// The chosen month of a chart: where a key moves it, and what a chart screen keeps of itself
// for the next visit while the page lasts, per lens: whether one-offs are left out, and the
// month chosen.
import type { Month } from "../totals/months.ts";

// The month a key chooses, by its index among `count`: ← and → one either way, stopping at
// the ends, Home and End the first and the last. Null for any other key, which the chart
// leaves to the browser.
export const chosenAfterKey = (key: string, index: number, count: number): number | null => {
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, index - 1);
    case "ArrowRight":
      return Math.min(count - 1, index + 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
};

export type ChartKept = { leaveOut: boolean; month: Month };

// What was kept, if the screen still shows its month. Anything else is left unused, and the
// screen opens afresh.
export const chartKeptOf = (value: unknown, months: readonly Month[]): ChartKept | null => {
  if (typeof value !== "object" || value === null) return null;
  const { leaveOut, month } = value as Record<string, unknown>;
  if (typeof leaveOut !== "boolean") return null;
  if (typeof month !== "string" || !months.includes(month)) return null;
  return { leaveOut, month };
};
