// Finds the payment series in a lens's categorised rows: what is paid again and again, at one
// counterparty, for about one amount, at one rhythm. Pure; the clock is passed in.
import { counterpartyKey, RHYTHMS } from "@money/shared";
import type { Category, Rhythm, TransactionRef } from "@money/shared";
import type { Row } from "../transactions/query.ts";

export type Series = {
  key: string;
  name: string;
  rhythm: Rhythm;
  // Oldest first.
  payments: Row[];
  latest: Row;
  // The most recent payment whose amount differs from the one before it; `before` in cents.
  change: { at: Row; before: number } | null;
  // YYYY-MM.
  next: string;
  ended: boolean;
  // The most recent 12 payments, newest first.
  anchors: TransactionRef[];
};

const PER_YEAR: Record<Rhythm, number> = { monthly: 12, quarterly: 4, "half-yearly": 2, yearly: 1 };
const MONTHS: Record<Rhythm, number> = { monthly: 1, quarterly: 3, "half-yearly": 6, yearly: 12 };

export const perYear = (rhythm: Rhythm): number => PER_YEAR[rhythm];
export const rhythmMonths = (rhythm: Rhythm): number => MONTHS[rhythm];

// The spec's windows, in days, and the fewest payments, tried in this order.
const WINDOWS: Record<Rhythm, { from: number; to: number; least: number }> = {
  monthly: { from: 26, to: 35, least: 4 },
  quarterly: { from: 84, to: 98, least: 3 },
  "half-yearly": { from: 175, to: 190, least: 3 },
  yearly: { from: 350, to: 380, least: 2 },
};

const SPLIT = 1.25;
const ANCHORS = 12;
const EXCLUDED_GROUPS = new Set(["income", "between-us", "not-spending"]);

const dayNumber = (date: string): number => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

const byDate = (a: Row, b: Row): number =>
  a.transaction.date < b.transaction.date
    ? -1
    : a.transaction.date > b.transaction.date
      ? 1
      : a.transaction.id < b.transaction.id
        ? -1
        : a.transaction.id > b.transaction.id
          ? 1
          : 0;

const amountOut = (row: Row): number => -row.transaction.amount;

// The group of a category, following merges as Totals does.
const groupOf = (id: string, byId: ReadonlyMap<string, Category>): string => {
  let category = byId.get(id);
  while (category !== undefined && category.merged_into !== undefined) {
    category = byId.get(category.merged_into);
  }
  if (category === undefined)
    throw new Error("a transaction is categorised as an unknown category");
  return category.group;
};

const isRead = (row: Row, byId: ReadonlyMap<string, Category>): boolean => {
  const { transaction, categorised, oneOff } = row;
  if (categorised.own || oneOff !== null) return false;
  if (transaction.amount >= 0 || transaction.currency !== "EUR") return false;
  if (counterpartyKey(transaction) === null) return false;
  return categorised.category === null || !EXCLUDED_GROUPS.has(groupOf(categorised.category, byId));
};

// Payments sorted by amount split wherever one is more than 1.25 times the one before.
const amountGroups = (rows: readonly Row[]): Row[][] => {
  const sorted = [...rows].sort((a, b) => amountOut(a) - amountOut(b));
  const groups: Row[][] = [];
  for (const row of sorted) {
    const current = groups[groups.length - 1];
    const last = current?.[current.length - 1];
    if (current !== undefined && last !== undefined && amountOut(row) <= SPLIT * amountOut(last)) {
      current.push(row);
    } else {
      groups.push([row]);
    }
  }
  return groups.map((g) => g.sort(byDate));
};

// The chains of one rhythm over date-ordered payments; each payment is in at most one.
const chainsOf = (payments: readonly Row[], rhythm: Rhythm): Row[][] => {
  const { from, to } = WINDOWS[rhythm];
  const used = new Set<Row>();
  const chains: Row[][] = [];
  for (const start of payments) {
    if (used.has(start)) continue;
    const chain = [start];
    used.add(start);
    let last = start;
    for (const candidate of payments) {
      if (used.has(candidate)) continue;
      const gap = dayNumber(candidate.transaction.date) - dayNumber(last.transaction.date);
      if (gap < from) continue;
      if (gap > to) break;
      chain.push(candidate);
      used.add(candidate);
      last = candidate;
    }
    chains.push(chain);
  }
  return chains;
};

// Rhythms are tried in order, each over the payments not yet in a series.
const seriesOfGroup = (group: readonly Row[]): { rhythm: Rhythm; payments: Row[] }[] => {
  const found: { rhythm: Rhythm; payments: Row[] }[] = [];
  let left = [...group];
  for (const rhythm of RHYTHMS) {
    const { least } = WINDOWS[rhythm];
    const taken = new Set<Row>();
    for (const chain of chainsOf(left, rhythm)) {
      if (chain.length < least) continue;
      const first = dayNumber(chain[0].transaction.date);
      const lastDay = dayNumber(chain[chain.length - 1].transaction.date);
      const members = new Set(chain);
      const passedOver = left.filter((r) => {
        const day = dayNumber(r.transaction.date);
        return !members.has(r) && day > first && day < lastDay;
      }).length;
      if (passedOver > Math.floor(chain.length / 4)) continue;
      found.push({ rhythm, payments: chain });
      for (const r of chain) taken.add(r);
    }
    left = left.filter((r) => !taken.has(r));
  }
  return found;
};

const addMonths = (year: number, month: number, months: number): [number, number] => {
  const index = year * 12 + (month - 1) + months;
  return [Math.floor(index / 12), (index % 12) + 1];
};

const monthOf = (date: string): [number, number] => [
  Number(date.slice(0, 4)),
  Number(date.slice(5, 7)),
];

const nextAndEnded = (
  latestDate: string,
  rhythm: Rhythm,
  now: Date,
): { next: string; ended: boolean } => {
  const [ly, lm] = monthOf(latestDate);
  const [ny, nm] = addMonths(ly, lm, MONTHS[rhythm]);
  const next = `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
  // Half the rhythm after the first day of the next month: 15 days, or 1½, 3, 6 months.
  const halfMonths = rhythm === "monthly" ? 0 : MONTHS[rhythm] / 2;
  const wholeMonths = Math.floor(halfMonths);
  const [ey, em] = addMonths(ny, nm, wholeMonths);
  const days = rhythm === "monthly" || halfMonths % 1 !== 0 ? 15 : 0;
  const deadline = Date.UTC(ey, em - 1, 1 + days);
  return { next, ended: now.getTime() > deadline };
};

const changeOf = (payments: readonly Row[]): Series["change"] => {
  for (let i = payments.length - 1; i > 0; i -= 1) {
    const at = payments[i];
    const before = payments[i - 1];
    if (at.transaction.amount !== before.transaction.amount)
      return { at, before: amountOut(before) };
  }
  return null;
};

export const findSeries = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  now: Date;
}): Series[] => {
  const byId = new Map(input.categories.map((c) => [c.id, c]));
  const byCounterparty = new Map<string, Row[]>();
  for (const row of input.rows) {
    if (!isRead(row, byId)) continue;
    const key = counterpartyKey(row.transaction)!;
    byCounterparty.set(key, [...(byCounterparty.get(key) ?? []), row]);
  }
  const all: Series[] = [];
  for (const [key, rows] of byCounterparty) {
    const candidates = amountGroups(rows).flatMap((group) => seriesOfGroup(group));
    const inSeries = new Set(candidates.flatMap((c) => c.payments));
    const strays = rows.filter((r) => !inSeries.has(r));
    // Other visits between a candidate's first and last payment, in any amount group, that
    // belong to no series: more than a quarter of its own show a shop, not a cost.
    const kept = candidates.filter(({ payments }) => {
      const first = payments[0].transaction.date;
      const last = payments[payments.length - 1].transaction.date;
      const between = strays.filter(
        (r) => r.transaction.date > first && r.transaction.date < last,
      ).length;
      return between <= Math.floor(payments.length / 4);
    });
    for (const { rhythm, payments } of kept) {
      const latest = payments[payments.length - 1];
      all.push({
        key,
        name: latest.transaction.counterparty_name ?? key,
        rhythm,
        payments,
        latest,
        change: changeOf(payments),
        ...nextAndEnded(latest.transaction.date, rhythm, input.now),
        anchors: payments
          .slice(-ANCHORS)
          .reverse()
          .map(({ transaction: t }) => ({ account: t.account, source: t.source, id: t.id })),
      });
    }
  }
  return all.sort((a, b) => byDate(b.latest, a.latest));
};
