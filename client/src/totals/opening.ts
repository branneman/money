// What a cell of the totals opens on the Transactions screen: the view it counts, kept for the
// lens so the screen opens on it.
import { EMPTY_FILTERS } from "../transactions/query.ts";
import { freshView, keptView } from "../transactions/remembered.ts";
import type { View } from "../transactions/remembered.ts";
import type { Opens } from "./table.ts";

export const viewForCell = (
  opens: NonNullable<Opens>,
  from: string,
  to: string,
  leaveOutOneOffs: boolean,
): View => ({
  ...freshView([]),
  filters: {
    ...EMPTY_FILTERS,
    categories: opens.categories,
    direction: opens.direction,
    savings: opens.savings ?? null,
    from,
    to,
    oneOffs: leaveOutOneOffs ? "without" : null,
  },
});

// The value to keep under the lens's view key, with the accounts the screen opens on.
export const keptForCell = (view: View, opening: readonly string[]) => keptView(view, opening);
