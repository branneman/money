import type { Transaction } from "../archive/normalise.ts";
import { identityOf } from "../archive/record.ts";
import { UNCATEGORISED } from "./documents.ts";
import type { Category, Override, Rule, Trip } from "./documents.ts";
import { isBetweenOwn } from "./own.ts";
import type { OwnNumbers } from "./own.ts";
import { cleanText } from "./text.ts";
import { isDated, tripOn } from "./trips.ts";

// A trip's why: `added` when the payment is added to it, otherwise it holds the day. `below` is
// what the rules without a date give on a trip's days (the resolved category, or null for
// uncategorised), so a trip can say what it took from each category; null for an added payment.
export type Why =
  | { kind: "hand"; by: string; at: string }
  | { kind: "trip"; tripId: string; added: boolean; below: string | null }
  | { kind: "rule"; ruleId: string; index: number }
  | { kind: "none" };

// What the overrides and rules give: `category` is the resolved id, or null for uncategorised.
export type Assigned = { own: false; category: string | null; why: Why };

// A transfer between two accounts of the same owner set has no category at all, so every
// reader decides what it is there rather than reading it as uncategorised.
export type Categorised = Assigned | { own: true };

export const isUncategorised = (c: Categorised): boolean => !c.own && c.category === null;

// A merge is followed once (validators allow no chains). Deleted or unknown gives null.
export const resolveCategory = (id: string, categories: readonly Category[]): string | null => {
  const found = categories.find((c) => c.id === id);
  if (found === undefined) return null;
  const target =
    found.merged_into === undefined ? found : categories.find((c) => c.id === found.merged_into);
  if (target === undefined || target.deleted === true) return null;
  return target.id;
};

// Every category id, resolved once per call; an id that is absent from the map is unknown.
type Resolved = ReadonlyMap<string, string | null>;

const resolveAll = (categories: readonly Category[]): Resolved =>
  new Map(categories.map((c) => [c.id, resolveCategory(c.id, categories)] as const));

export type Clean = (text: string) => string;

// Phrase conditions match exactly as phraseMatches (text.ts) does: the cleaned phrase,
// padded with a space each side, is a substring of the cleaned text padded the same way.
// Each phrase is cleaned once per compile, and each transaction's texts at most once per
// call, rather than both once for every transaction and rule.
const padded = (clean: Clean, text: string): string => ` ${clean(text)} `;

// A phrase that cleans to nothing never matches, so it is dropped; a condition left with
// no phrases holds for nothing.
const compilePhrases = (
  clean: Clean,
  phrases: readonly string[] | undefined,
): readonly string[] | null =>
  phrases === undefined ? null : phrases.map((p) => padded(clean, p)).filter((p) => p !== "  ");

export type CompiledRule = {
  rule: Rule;
  counterpartyName: RegExp | null;
  description: RegExp | null;
  counterpartyPhrases: readonly string[] | null;
  descriptionPhrases: readonly string[] | null;
};

export const compile = (clean: Clean, rule: Rule): CompiledRule => ({
  rule,
  counterpartyName:
    rule.match.counterparty_name === undefined
      ? null
      : new RegExp(rule.match.counterparty_name, "i"),
  description:
    rule.match.description === undefined ? null : new RegExp(rule.match.description, "i"),
  counterpartyPhrases: compilePhrases(clean, rule.match.counterparty_contains),
  descriptionPhrases: compilePhrases(clean, rule.match.description_contains),
});

// One transaction's cleaned, padded texts, each cleaned the first time a rule asks.
type Texts = { name: () => string | null; description: () => string };

export const textsOf = (clean: Clean, t: Transaction): Texts => {
  let name: string | null | undefined;
  let description: string | undefined;
  return {
    name: () => {
      if (name === undefined)
        name = t.counterparty_name === null ? null : padded(clean, t.counterparty_name);
      return name;
    },
    description: () => {
      if (description === undefined) description = padded(clean, t.description);
      return description;
    },
  };
};

// Every condition but takes_from.
export const compiledMatches = (
  { rule, counterpartyName, description, counterpartyPhrases, descriptionPhrases }: CompiledRule,
  t: Transaction,
  texts: Texts,
): boolean => {
  const m = rule.match;
  const name = t.counterparty_name;
  if (m.accounts !== undefined && !m.accounts.includes(t.account)) return false;
  if (m.direction === "out" && !(t.amount < 0)) return false;
  if (m.direction === "in" && !(t.amount > 0)) return false;
  if (counterpartyName !== null && !(name !== null && counterpartyName.test(name))) return false;
  if (
    m.counterparty_accounts !== undefined &&
    !(t.counterparty_account !== null && m.counterparty_accounts.includes(t.counterparty_account))
  )
    return false;
  if (description !== null && !description.test(t.description)) return false;
  const size = Math.abs(t.amount);
  if (m.amount_min !== undefined && size < m.amount_min) return false;
  if (m.amount_max !== undefined && size > m.amount_max) return false;
  if (m.date_from !== undefined && t.date < m.date_from) return false;
  if (m.date_to !== undefined && t.date > m.date_to) return false;
  if (counterpartyPhrases !== null) {
    const cleaned = texts.name();
    if (cleaned === null || !counterpartyPhrases.some((p) => cleaned.includes(p))) return false;
  }
  if (descriptionPhrases !== null) {
    const cleaned = texts.description();
    if (!descriptionPhrases.some((p) => cleaned.includes(p))) return false;
  }
  return true;
};

export const ruleMatches = (rule: Rule, transaction: Transaction): boolean =>
  compiledMatches(compile(cleanText, rule), transaction, textsOf(cleanText, transaction));

type Hit = { category: string; ruleId: string; index: number } | null;

// Whether a takes_from holds over what is below it. Entries are read through merges; one that
// resolves to nothing never holds.
const takesFromHolds = (
  takesFrom: readonly string[],
  below: string | null,
  resolved: Resolved,
): boolean =>
  takesFrom.some((entry) =>
    entry === UNCATEGORISED ? below === null : below !== null && resolved.get(entry) === below,
  );

// The first rule at or after `from` that matches and holds; no override consulted.
// `memo` keeps one transaction's answers per start index, so a chain of takes_from
// rules scans once rather than once per rule.
const scan = (
  transaction: Transaction,
  texts: Texts,
  rules: readonly CompiledRule[],
  resolved: Resolved,
  from: number,
  memo: Map<number, Hit>,
): Hit => {
  const known = memo.get(from);
  if (known !== undefined) return known;
  let hit: Hit = null;
  for (let index = from; index < rules.length && hit === null; index++) {
    const compiled = rules[index];
    const category = resolved.get(compiled.rule.category) ?? null;
    if (category === null || !compiledMatches(compiled, transaction, texts)) continue;
    const takesFrom = compiled.rule.match.takes_from;
    if (takesFrom !== undefined) {
      const below = scan(transaction, texts, rules, resolved, index + 1, memo);
      if (!takesFromHolds(takesFrom, below?.category ?? null, resolved)) continue;
    }
    hit = { category, ruleId: compiled.rule.id, index };
  }
  memo.set(from, hit);
  return hit;
};

// A set's trips, ready for one call: each added payment's trip by its identity, and the
// ruleset's rules without a date, which are all a trip's takes_from reads. Nothing outside this
// file knows how a trip comes before the rules.
type CompiledTrips = {
  trips: readonly Trip[];
  added: ReadonlyMap<string, Trip>;
  undated: readonly CompiledRule[];
};

const compileTrips = (trips: readonly Trip[], rules: readonly CompiledRule[]): CompiledTrips => ({
  trips,
  added: new Map(
    trips.flatMap((trip) => trip.payments.map((ref) => [identityOf(ref), trip] as const)),
  ),
  undated: rules.filter((compiled) => !isDated(compiled.rule)),
});

// The trip's answer, or null when it gives none: first the trip the transaction is added to,
// then the trip whose days hold its date, when the rules without a date give it one of the
// trip's takes_from. A trip whose category is deleted gives nothing.
const byTrip = (
  transaction: Transaction,
  texts: Texts,
  trips: CompiledTrips,
  resolved: Resolved,
): Assigned | null => {
  const added = trips.added.get(identityOf(transaction));
  if (added !== undefined) {
    const category = resolved.get(added.category) ?? null;
    if (category !== null)
      return {
        own: false,
        category,
        why: { kind: "trip", tripId: added.id, added: true, below: null },
      };
  }
  const onItsDays = tripOn(trips.trips, transaction.date);
  if (onItsDays === null) return null;
  const category = resolved.get(onItsDays.category) ?? null;
  if (category === null) return null;
  const below = scan(transaction, texts, trips.undated, resolved, 0, new Map())?.category ?? null;
  if (!takesFromHolds(onItsDays.takes_from, below, resolved)) return null;
  return { own: false, category, why: { kind: "trip", tripId: onItsDays.id, added: false, below } };
};

const assign = (
  clean: Clean,
  transaction: Transaction,
  rules: readonly CompiledRule[],
  overrides: ReadonlyMap<string, Override>,
  resolved: Resolved,
  trips: CompiledTrips,
): Assigned => {
  const override = overrides.get(identityOf(transaction));
  if (override !== undefined) {
    const category = resolved.get(override.category) ?? null;
    if (category !== null)
      return { own: false, category, why: { kind: "hand", by: override.by, at: override.at } };
  }
  const texts = textsOf(clean, transaction);
  const trip = byTrip(transaction, texts, trips, resolved);
  if (trip !== null) return trip;
  const hit = scan(transaction, texts, rules, resolved, 0, new Map());
  if (hit === null) return { own: false, category: null, why: { kind: "none" } };
  return {
    own: false,
    category: hit.category,
    why: { kind: "rule", ruleId: hit.ruleId, index: hit.index },
  };
};

// Own accounts are answered first, so no override, trip or rule ever sees such a transfer.
const categoriseCompiled = (
  clean: Clean,
  transaction: Transaction,
  rules: readonly CompiledRule[],
  overrides: ReadonlyMap<string, Override>,
  resolved: Resolved,
  trips: CompiledTrips,
  own: OwnNumbers,
): Categorised =>
  isBetweenOwn(transaction, own)
    ? { own: true }
    : assign(clean, transaction, rules, overrides, resolved, trips);

// The overrides', trips' and rules' answer for one transaction. It does not check for a
// transfer between own accounts, which has no category: its callers rule that out first.
export const categoriseOne = (
  transaction: Transaction,
  rules: readonly Rule[],
  overrides: ReadonlyMap<string, Override>,
  categories: readonly Category[],
  trips: readonly Trip[],
): Assigned => {
  const compiled = rules.map((r) => compile(cleanText, r));
  return assign(
    cleanText,
    transaction,
    compiled,
    overrides,
    resolveAll(categories),
    compileTrips(trips, compiled),
  );
};

// The cleanup is passed in only so a test can count it; the package exports categoriseAll.
// `own` is the plain numbers of the transactions' owner set (ownNumbers), and `trips` that
// set's trips.
export const categoriseAllWith =
  (clean: Clean) =>
  (
    transactions: readonly Transaction[],
    rules: readonly Rule[],
    overrides: readonly Override[],
    categories: readonly Category[],
    own: OwnNumbers,
    trips: readonly Trip[],
  ): Map<string, Categorised> => {
    const compiled = rules.map((r) => compile(clean, r));
    const compiledTrips = compileTrips(trips, compiled);
    const resolved = resolveAll(categories);
    const byIdentity = new Map(overrides.map((o) => [identityOf(o.transaction), o] as const));
    return new Map(
      transactions.map(
        (t) =>
          [
            identityOf(t),
            categoriseCompiled(clean, t, compiled, byIdentity, resolved, compiledTrips, own),
          ] as const,
      ),
    );
  };

export const categoriseAll = categoriseAllWith(cleanText);
