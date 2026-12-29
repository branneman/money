// What the What recurs screen says of a found series or category and of a cost on the list, as
// words: its rhythm, what it is based on, when it is next due, and why it counts nothing. Pure.
import { recursCopy } from "../copy.ts";
import {
  formatAmount,
  formatMonth,
  formatMonthLong,
  formatMonthShort,
  formatWholeEuros,
} from "../format.ts";
import type { Row } from "../transactions/query.ts";
import type { CostLine, Found } from "./list.ts";
import { defaultTick } from "./list.ts";

export const euros = (cents: number): string => formatWholeEuros(cents, { symbol: true });

// "Yearly, Jan · 6 times", "Quarterly · since 2022", "Category, average year".
export const foundRhythm = (found: Found): string => {
  if (found.kind === "category") return recursCopy.categoryAverage;
  const { series } = found;
  if (series.rhythm === "yearly")
    return recursCopy.yearlyIn(formatMonthShort(series.next), series.payments.length);
  return recursCopy.sinceYear(
    recursCopy.rhythmLead[series.rhythm],
    series.payments[0].transaction.date.slice(0, 4),
  );
};

// Whether Yes ticks it to save for.
export const foundSaves = (found: Found): boolean =>
  found.kind === "category" ? true : defaultTick(found.series.rhythm);

// "Series, yearly", "Category, average year", "Series, to yearly in Jan", "Our own amount".
export const basisWords = (line: CostLine): string => {
  const { cost } = line;
  if (cost.basis === "own") {
    if ("series" in cost.of && cost.own !== undefined)
      return recursCopy.basisSeriesOwn(
        recursCopy.rhythmWords[cost.own.rhythm],
        cost.own.from === undefined ? null : formatMonthShort(cost.own.from),
      );
    return recursCopy.basisOwn;
  }
  if ("series" in cost.of) {
    if (cost.basis === "last-12") return recursCopy.basisSeriesLast12;
    return line.series === null
      ? recursCopy.basisSeries("")
      : recursCopy.basisSeries(recursCopy.rhythmWords[line.series.rhythm]);
  }
  return cost.basis === "last-12"
    ? recursCopy.basisCategoryLast12
    : recursCopy.basisCategoryAverage;
};

// When it is next due: "Feb 2027", "Feb and Jul", "Through the year"; "" when not known.
export const nextWords = (line: CostLine): string => {
  const { next } = line;
  if (next === null) return "";
  if (next === "through-the-year") return recursCopy.throughTheYear;
  if ("month" in next) return formatMonth(next.month);
  return recursCopy.nextMonths(next.months.map((number) => formatMonthShort(`2000-${number}`)));
};

// Why a cost counts nothing, or null when it counts.
export const nothingCounted = (line: CostLine): string | null => {
  if (line.state === "counts") return null;
  if (line.state === "merged" && line.under !== null) return recursCopy.countedUnder(line.under);
  if (line.state === "not-found" || line.series === null) return recursCopy.notFound;
  return recursCopy.ended(formatMonthLong(line.series.latest.transaction.date.slice(0, 7)));
};

// A one-off left out of a category's average, by its note or else the shop, and its amount.
const oneOffWords = ({ transaction, oneOff }: Row): string =>
  recursCopy.oneOffNamed(
    oneOff?.note ?? transaction.counterparty_name ?? transaction.description,
    euros(-transaction.amount),
  );

// A cost's amount and why it is that, in sentences, for its panel; what it counts nothing for,
// when it does not count.
export const whyWords = (line: CostLine): string => {
  const missing = nothingCounted(line);
  if (missing !== null) return missing;
  if (line.year === null || line.month === null) throw new Error("a counted cost has no amount");
  const { cost } = line;
  const head = recursCopy.perYearAndMonth(euros(line.year), euros(line.month));
  const own = cost.own;
  if (cost.basis === "own") {
    if (own === undefined) throw new Error("a cost on its own amount has none");
    return `${head} ${recursCopy.ownWhy(formatAmount(own.amount, "EUR"), recursCopy.rhythmWords[own.rhythm])}`;
  }
  if (cost.basis === "last-12") return `${head} ${recursCopy.last12Why}`;
  if (cost.basis === "latest") {
    if (line.series === null) throw new Error("a series cost has no series");
    const latest = formatAmount(-line.series.latest.transaction.amount, "EUR");
    return `${head} ${recursCopy.latestWhy(latest, recursCopy.rhythmWords[line.series.rhythm])}`;
  }
  if (line.years === null) throw new Error("a category cost has no years");
  const why = line.years.fallback
    ? recursCopy.categoryFallbackWhy
    : recursCopy.categoryAverageWhy(
        [...line.years.basisYears].sort((a, b) => a - b),
        line.years.leftOutOneOffs.map(oneOffWords),
      );
  return `${head} ${why}`;
};
