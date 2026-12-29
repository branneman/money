// The transactions a cost of What recurs stands for, so Transactions shows exactly the rows its
// figure is made of: a series' payments, or a category's counted rows, whole or one year of
// them. Pure.
import { identityOf } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import type { CostLine } from "./list.ts";

// The rows of the cost named, or null when no cost of the list has that id. One year is a
// category's complete year as its panel lists it; a year that is none of them holds nothing.
export const recursRows = (
  lines: readonly CostLine[],
  recurs: { cost: string; year?: number },
): Row[] | null => {
  const line = lines.find((l) => l.cost.id === recurs.cost);
  if (line === undefined) return null;
  if (recurs.year === undefined) return line.shown;
  if (line.years?.soFar?.year === recurs.year) return line.years.soFar.rows;
  const prefix = `${recurs.year}-`;
  return (line.years?.kept ?? []).filter((r) => r.transaction.date.startsWith(prefix));
};

// The rows kept to those of the cost, or all of them when no cost is named.
export const withinRecurs = (
  rows: readonly Row[],
  scope: readonly Row[] | null,
): readonly Row[] => {
  if (scope === null) return rows;
  const keys = new Set(scope.map((r) => identityOf(r.transaction)));
  return rows.filter((r) => keys.has(identityOf(r.transaction)));
};
