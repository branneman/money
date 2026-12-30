// What a draw opens on the Transactions screen: the row of its transfer, as near as the
// filters can say it: the account and day of the row, and the transfer's size, which the
// shares add up to. Kept for the lens, as a cell of Totals is, so the screen opens on it.
import type { Draw } from "@money/shared";

import { EMPTY_FILTERS } from "../transactions/query.ts";
import { freshView } from "../transactions/remembered.ts";
import type { View } from "../transactions/remembered.ts";

// Cents as an amount the filter's field reads: 150050 as "1500.50".
const typed = (cents: number): string => (cents / 100).toFixed(2);

export const viewForDraw = (draw: Draw, date: string): View => {
  const size = typed(draw.from.reduce((sum, share) => sum + share.amount, 0));
  return {
    ...freshView([]),
    filters: { ...EMPTY_FILTERS, accounts: [draw.of.account], from: date, to: date },
    amountText: { min: size, max: size },
  };
};
