// The list of what recurs: found series and categories, the stored costs set against them,
// and what to set aside. Pure; the clock is passed in.
import { answeredCategories, transactionKey } from "@money/shared";
import type { Category, Dismissal, RecurringCost, RecurringDocument, Rhythm } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { categoryLastTwelve, categoryYears, lastTwelve } from "./amounts.ts";
import type { CategoryYears } from "./amounts.ts";
import { findSeries, perYear } from "./series.ts";
import type { Series } from "./series.ts";

export type Found =
  | { kind: "series"; series: Series }
  | { kind: "category"; category: Category; years: CategoryYears };

export type CostLine = {
  cost: RecurringCost;
  series: Series | null;
  years: CategoryYears | null;
  // The rows the cost's figure is made of, which Transactions shows: a series' payments, a
  // category's counted rows in the years or months its basis reads; none for a cost by hand.
  shown: Row[];
  state: "counts" | "not-found" | "ended";
  // Cents a year and unrounded cents a month; null when the cost counts nothing.
  year: number | null;
  month: number | null;
  next: { month: string } | { months: string[] } | "through-the-year" | null;
};

export type RecurList = {
  found: Found[];
  saved: CostLine[];
  notSaved: CostLine[];
  dismissed: Array<{ dismissal: Dismissal; label: string }>;
  savedYear: number;
  savedMonth: number;
  notSavedMonth: number;
  counting: number;
  total: number;
};

// A series is not yet a payment a month in the tick: a monthly one is kept out by default.
export const defaultTick = (rhythm: Rhythm | null): boolean => rhythm !== "monthly";

type Entry = RecurringCost | Dismissal;

const keysOf = (series: Series): Set<string> =>
  new Set(series.payments.map(({ transaction: t }) => transactionKey(t)));

// Which stored entry each series belongs to, and which series each cost is given. A series goes
// to the entry with most of its anchors in it, a cost before a dismissal, then the one listed
// first; a cost's series is the one holding most of its anchors, the others answered only.
const matchSeries = (
  all: readonly Series[],
  doc: RecurringDocument,
): { answered: Set<Series>; seriesOf: Map<string, Series> } => {
  const entries: Entry[] = [...doc.costs, ...doc.dismissed];
  const answered = new Set<Series>();
  const best = new Map<string, { series: Series; held: number }>();
  for (const series of all) {
    const keys = keysOf(series);
    let chosen: { entry: Entry; held: number } | null = null;
    for (const entry of entries) {
      if (!("series" in entry.of)) continue;
      const held = entry.of.series.filter((a) => keys.has(transactionKey(a))).length;
      if (held > 0 && (chosen === null || held > chosen.held)) chosen = { entry, held };
    }
    if (chosen === null) continue;
    answered.add(series);
    const current = best.get(chosen.entry.id);
    if (current === undefined || chosen.held > current.held)
      best.set(chosen.entry.id, { series, held: chosen.held });
  }
  return { answered, seriesOf: new Map([...best].map(([id, b]) => [id, b.series])) };
};

// The category a stored id stands for once merges are followed; null when it is deleted or
// unknown.
const resolve = (id: string, byId: ReadonlyMap<string, Category>): Category | null => {
  let category = byId.get(id);
  while (category !== undefined && category.merged_into !== undefined)
    category = byId.get(category.merged_into);
  return category === undefined || category.deleted === true ? null : category;
};

const bySize = (a: CostLine, b: CostLine): number => {
  if (a.year === null || b.year === null) return a.year === b.year ? 0 : a.year === null ? 1 : -1;
  return b.year - a.year;
};

const sum = (lines: readonly CostLine[], field: "year" | "month"): number =>
  lines.reduce((total, line) => total + (line[field] ?? 0), 0);

export const recurList = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  doc: RecurringDocument;
  now: Date;
}): RecurList => {
  const { rows, categories, doc, now } = input;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const all = findSeries({ rows, categories, now });
  const { answered, seriesOf } = matchSeries(all, doc);
  const costSeries = new Set(
    doc.costs.flatMap((cost) => {
      const series = seriesOf.get(cost.id);
      return series === undefined ? [] : [series];
    }),
  );
  const leaveOut = new Set(
    [...costSeries].flatMap((s) => s.payments.map(({ transaction: t }) => transactionKey(t))),
  );
  const yearsOf = (id: string): CategoryYears =>
    categoryYears({ rows, categories, category: id, leaveOut, now });
  const lineOf = (cost: RecurringCost): CostLine => {
    const none = { year: null, month: null, shown: [] };
    const own = cost.own;
    const ownYear = own === undefined ? null : own.amount * perYear(own.rhythm);
    const counted = (
      year: number,
      rest: Pick<CostLine, "series" | "years" | "next" | "shown">,
    ): CostLine => ({ cost, ...rest, state: "counts", year, month: year / 12 });
    if ("hand" in cost.of) {
      if (ownYear === null) throw new Error("a cost by hand has no amount of its own");
      return counted(ownYear, {
        series: null,
        years: null,
        shown: [],
        next: own?.from === undefined ? null : { month: own.from },
      });
    }
    if ("series" in cost.of) {
      const series = seriesOf.get(cost.id) ?? null;
      if (series === null)
        return { cost, series, years: null, state: "not-found", next: null, ...none };
      const shown = series.payments;
      if (series.ended && cost.basis !== "own")
        return {
          cost,
          series,
          years: null,
          state: "ended",
          next: { month: series.next },
          ...none,
          shown,
        };
      const year =
        cost.basis === "latest"
          ? -series.latest.transaction.amount * perYear(series.rhythm)
          : cost.basis === "last-12"
            ? lastTwelve(series.payments, now)
            : ownYear;
      if (year === null) throw new Error("a cost on its own amount has none");
      return counted(year, {
        series,
        shown,
        years: null,
        next: { month: own?.from ?? series.next },
      });
    }
    const category = resolve(cost.of.category, byId);
    if (category === null)
      return { cost, series: null, years: null, state: "not-found", next: null, ...none };
    const years = yearsOf(category.id);
    const lastYear =
      cost.basis === "last-12"
        ? categoryLastTwelve({ rows, categories, category: category.id, leaveOut, now })
        : null;
    const year = cost.basis === "average" ? years.average : (lastYear?.cents ?? ownYear);
    if (year === null) throw new Error("a cost on its own amount has none");
    const next =
      own?.from !== undefined
        ? { month: own.from }
        : years.months.length > 0
          ? { months: years.months }
          : ("through-the-year" as const);
    return counted(year, { series: null, years, shown: lastYear?.rows ?? years.kept, next });
  };

  const lines = doc.costs.map(lineOf);
  const saved = lines.filter((l) => l.cost.save).sort(bySize);
  const notSaved = lines.filter((l) => !l.cost.save).sort(bySize);

  const answeredCats = new Set(
    [...answeredCategories(doc).keys()].map((id) => resolve(id, byId)?.id ?? id),
  );
  const foundSeries: Found[] = all
    .filter((s) => !s.ended && !answered.has(s))
    .map((series) => ({ kind: "series", series }));
  const foundCategories: Found[] = categories
    .filter((c) => c.deleted !== true && c.merged_into === undefined)
    .filter((c) => c.group === "irregular" && !answeredCats.has(c.id))
    .map((category) => ({ category, years: yearsOf(category.id) }))
    .filter(({ years }) => years.average > 0)
    .sort((a, b) => a.category.name.localeCompare(b.category.name))
    .map(({ category, years }) => ({ kind: "category", category, years }));

  const label = (d: Dismissal): string => {
    if ("category" in d.of) return resolve(d.of.category, byId)?.name ?? d.of.category;
    const anchors = new Set(d.of.series.map(transactionKey));
    const hit = rows.find((r) => anchors.has(transactionKey(r.transaction)));
    return hit?.transaction.counterparty_name ?? "";
  };

  const savedLines = saved.filter((l) => l.state === "counts");
  const notSavedLines = notSaved.filter((l) => l.state === "counts");
  return {
    found: [...foundSeries, ...foundCategories],
    saved,
    notSaved,
    dismissed: doc.dismissed.map((dismissal) => ({ dismissal, label: label(dismissal) })),
    savedYear: sum(savedLines, "year"),
    savedMonth: sum(savedLines, "month"),
    notSavedMonth: sum(notSavedLines, "month"),
    counting: lines.filter((l) => l.state === "counts").length,
    total: lines.length,
  };
};
