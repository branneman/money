// The list of what recurs: found series and categories, the stored costs set against them,
// and what to set aside. Pure; the clock is passed in.
import { answeredCategories, transactionKey } from "@money/shared";
import type { Category, Dismissal, RecurringCost, RecurringDocument, Rhythm } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { categoryLastTwelve, categoryYears, lastTwelve } from "./amounts.ts";
import type { CategoryYears } from "./amounts.ts";
import { findSeries, perYear, rhythmMonths } from "./series.ts";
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
  // "merged": the cost's category was merged into one another cost of the list already counts,
  // so it counts nothing here and `under` names that category.
  state: "counts" | "not-found" | "ended" | "merged";
  under: string | null;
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
  // The payments the list's series costs, and the ones they claimed, are made of, by
  // transactionKey: left out of every category's year, as each series counts them itself.
  leaveOut: ReadonlySet<string>;
};

// A series is not yet a payment a month in the tick: a monthly one is kept out by default.
export const defaultTick = (rhythm: Rhythm | null): boolean => rhythm !== "monthly";

type Entry = RecurringCost | Dismissal;

const keysOf = (series: Series): Set<string> =>
  new Set(series.payments.map(({ transaction: t }) => transactionKey(t)));

// Which stored entry each series belongs to, and which series each cost is given. A series goes
// to the entry with most of its anchors in it, a cost before a dismissal, then the one listed
// first; a cost's series is the one holding most of its anchors, the others answered only. An
// entry whose series has ended takes over the unanswered series that goes on from it: the same
// counterparty and rhythm, first paid after the last payment of the series it has, the newest
// such, so a gap or a price rise does not bring back what was answered. A cost's series also
// claims, going backwards, each ended series at the same counterparty and rhythm that ended
// before it began. `earlier` holds the series a cost left or claimed, so its category leaves
// them out; a dismissal hides the series it reaches the same way but adds nothing to `earlier`.
const matchSeries = (
  all: readonly Series[],
  doc: RecurringDocument,
): { answered: Set<Series>; seriesOf: Map<string, Series>; earlier: Set<Series> } => {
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
  const seriesOf = new Map([...best].map(([id, b]) => [id, b.series]));
  const earlier = new Set<Series>();
  const lastDate = (s: Series): string => s.latest.transaction.date;
  // The series that go on from `from`, then the ended ones that came before the first claimed.
  const goesOn = (from: Series): Series | undefined =>
    all
      .filter(
        (c) =>
          !answered.has(c) &&
          c.key === from.key &&
          c.rhythm === from.rhythm &&
          c.payments[0].transaction.date > lastDate(from),
      )
      .sort((a, b) => (lastDate(b) < lastDate(a) ? -1 : 1))[0];
  const cameBefore = (to: Series): Series[] =>
    all.filter(
      (c) =>
        !answered.has(c) &&
        c.ended &&
        c.key === to.key &&
        c.rhythm === to.rhythm &&
        lastDate(c) < to.payments[0].transaction.date,
    );
  // Only a cost's earlier series are left out of its category's year: the cost counts them as
  // its own. A dismissal hides them and leaves the category whole.
  const claim = (entry: Entry, series: Series): void => {
    answered.add(series);
    if ("basis" in entry) earlier.add(series);
  };
  for (const entry of entries) {
    let current = seriesOf.get(entry.id);
    while (current !== undefined && current.ended) {
      const next = goesOn(current);
      if (next === undefined) break;
      if ("basis" in entry) earlier.add(current);
      answered.add(next);
      seriesOf.set(entry.id, next);
      current = next;
    }
    const claimed = seriesOf.get(entry.id);
    const queue = claimed === undefined ? [] : [claimed];
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      for (const before of cameBefore(at)) {
        claim(entry, before);
        queue.push(before);
      }
    }
  }
  return { answered, seriesOf, earlier };
};

// The category a stored id stands for once merges are followed; null when it is deleted or
// unknown.
const resolve = (id: string, byId: ReadonlyMap<string, Category>): Category | null => {
  let category = byId.get(id);
  while (category !== undefined && category.merged_into !== undefined)
    category = byId.get(category.merged_into);
  return category === undefined || category.deleted === true ? null : category;
};

// The categories the list answers, as the ids their stored ids resolve to once merges are
// followed.
export const answeredCategoryIds = (
  doc: RecurringDocument,
  categories: readonly Category[],
): Set<string> => {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return new Set([...answeredCategories(doc).keys()].map((id) => resolve(id, byId)?.id ?? id));
};

// The month `now` is in, YYYY-MM.
const monthOfNow = (now: Date): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

// `from` stepped by the rhythm to the first month that is not in the past.
const nextFrom = (from: string, rhythm: Rhythm, now: Date): string => {
  const current = monthOfNow(now);
  let index = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1;
  const step = rhythmMonths(rhythm);
  const target = Number(current.slice(0, 4)) * 12 + Number(current.slice(5, 7)) - 1;
  while (index < target) index += step;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
};

// The month an own amount is next due from, while it is not in the past; null otherwise.
const ownFrom = (own: RecurringCost["own"], now: Date): string | null =>
  own?.from !== undefined && own.from >= monthOfNow(now) ? own.from : null;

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
  const { answered, seriesOf, earlier } = matchSeries(all, doc);
  const costSeries = new Set(
    doc.costs.flatMap((cost) => {
      const series = seriesOf.get(cost.id);
      return series === undefined ? [] : [series];
    }),
  );
  const leaveOut = new Set(
    [...costSeries, ...earlier].flatMap((s) =>
      s.payments.map(({ transaction: t }) => transactionKey(t)),
    ),
  );
  const yearsOf = (id: string): CategoryYears =>
    categoryYears({ rows, categories, category: id, leaveOut, now });
  // The cost that counts each category: the first of the document to resolve to it.
  const countedBy = new Map<string, string>();
  const lineOf = (cost: RecurringCost): CostLine => {
    const none = { year: null, month: null, shown: [], under: null };
    const own = cost.own;
    const ownYear = own === undefined ? null : own.amount * perYear(own.rhythm);
    const counted = (
      year: number,
      rest: Pick<CostLine, "series" | "years" | "next" | "shown">,
    ): CostLine => ({ cost, ...rest, state: "counts", under: null, year, month: year / 12 });
    if ("hand" in cost.of) {
      if (ownYear === null) throw new Error("a cost by hand has no amount of its own");
      return counted(ownYear, {
        series: null,
        years: null,
        shown: [],
        next: own?.from === undefined ? null : { month: nextFrom(own.from, own.rhythm, now) },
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
        next: {
          month: own?.from === undefined ? series.next : nextFrom(own.from, own.rhythm, now),
        },
      });
    }
    const category = resolve(cost.of.category, byId);
    if (category === null)
      return { cost, series: null, years: null, state: "not-found", next: null, ...none };
    const holder = countedBy.get(category.id);
    if (holder !== undefined && holder !== cost.id)
      return {
        cost,
        series: null,
        years: null,
        state: "merged",
        next: null,
        ...none,
        under: category.name,
      };
    countedBy.set(category.id, cost.id);
    const years = yearsOf(category.id);
    const lastYear =
      cost.basis === "last-12"
        ? categoryLastTwelve({ rows, categories, category: category.id, leaveOut, now })
        : null;
    const year = cost.basis === "average" ? years.average : (lastYear?.cents ?? ownYear);
    if (year === null) throw new Error("a cost on its own amount has none");
    const dueFrom = ownFrom(own, now);
    const next =
      dueFrom !== null
        ? { month: dueFrom }
        : years.months.length > 0
          ? { months: years.months }
          : ("through-the-year" as const);
    return counted(year, { series: null, years, shown: lastYear?.rows ?? years.kept, next });
  };

  const lines = doc.costs.map(lineOf);
  const saved = lines.filter((l) => l.cost.save).sort(bySize);
  const notSaved = lines.filter((l) => !l.cost.save).sort(bySize);

  const answeredCats = answeredCategoryIds(doc, categories);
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
    leaveOut,
  };
};
