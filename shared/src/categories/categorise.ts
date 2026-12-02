import type { Transaction } from "../archive/normalise.ts";
import { identityOf } from "../archive/record.ts";
import { UNCATEGORISED } from "./documents.ts";
import type { Category, Override, Rule } from "./documents.ts";
import { phraseMatches } from "./text.ts";

export type Why =
  | { kind: "hand"; by: string; at: string }
  | { kind: "rule"; ruleId: string; index: number }
  | { kind: "none" };

// `category` is the resolved id, or null for uncategorised.
export type Categorised = { category: string | null; why: Why };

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

type CompiledRule = { rule: Rule; counterpartyName: RegExp | null; description: RegExp | null };

const compile = (rule: Rule): CompiledRule => ({
  rule,
  counterpartyName:
    rule.match.counterparty_name === undefined
      ? null
      : new RegExp(rule.match.counterparty_name, "i"),
  description:
    rule.match.description === undefined ? null : new RegExp(rule.match.description, "i"),
});

// Every condition but takes_from.
const compiledMatches = (
  { rule, counterpartyName, description }: CompiledRule,
  t: Transaction,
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
  if (
    m.counterparty_contains !== undefined &&
    !(name !== null && m.counterparty_contains.some((p) => phraseMatches(p, name)))
  )
    return false;
  if (
    m.description_contains !== undefined &&
    !m.description_contains.some((p) => phraseMatches(p, t.description))
  )
    return false;
  return true;
};

export const ruleMatches = (rule: Rule, transaction: Transaction): boolean =>
  compiledMatches(compile(rule), transaction);

type Hit = { category: string; ruleId: string; index: number } | null;

// The first rule at or after `from` that matches and holds; no override consulted.
// `memo` keeps one transaction's answers per start index, so a chain of takes_from
// rules scans once rather than once per rule.
const scan = (
  transaction: Transaction,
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
    if (category === null || !compiledMatches(compiled, transaction)) continue;
    const takesFrom = compiled.rule.match.takes_from;
    if (takesFrom !== undefined) {
      const below = scan(transaction, rules, resolved, index + 1, memo);
      // Entries are read through merges; one that resolves to nothing never holds.
      const holds = takesFrom.some((entry) =>
        entry === UNCATEGORISED
          ? below === null
          : below !== null && resolved.get(entry) === below.category,
      );
      if (!holds) continue;
    }
    hit = { category, ruleId: compiled.rule.id, index };
  }
  memo.set(from, hit);
  return hit;
};

const categoriseCompiled = (
  transaction: Transaction,
  rules: readonly CompiledRule[],
  overrides: ReadonlyMap<string, Override>,
  resolved: Resolved,
): Categorised => {
  const override = overrides.get(identityOf(transaction));
  if (override !== undefined) {
    const category = resolved.get(override.category) ?? null;
    if (category !== null)
      return { category, why: { kind: "hand", by: override.by, at: override.at } };
  }
  const hit = scan(transaction, rules, resolved, 0, new Map());
  if (hit === null) return { category: null, why: { kind: "none" } };
  return { category: hit.category, why: { kind: "rule", ruleId: hit.ruleId, index: hit.index } };
};

export const categoriseOne = (
  transaction: Transaction,
  rules: readonly Rule[],
  overrides: ReadonlyMap<string, Override>,
  categories: readonly Category[],
): Categorised =>
  categoriseCompiled(transaction, rules.map(compile), overrides, resolveAll(categories));

export const categoriseAll = (
  transactions: readonly Transaction[],
  rules: readonly Rule[],
  overrides: readonly Override[],
  categories: readonly Category[],
): Map<string, Categorised> => {
  const compiled = rules.map(compile);
  const resolved = resolveAll(categories);
  const byIdentity = new Map(overrides.map((o) => [identityOf(o.transaction), o] as const));
  return new Map(
    transactions.map(
      (t) => [identityOf(t), categoriseCompiled(t, compiled, byIdentity, resolved)] as const,
    ),
  );
};
