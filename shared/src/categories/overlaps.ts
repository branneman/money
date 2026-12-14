import type { Transaction } from "../archive/normalise.ts";
import { compile, compiledMatches, textsOf } from "./categorise.ts";
import type { Clean } from "./categorise.ts";
import type { Rule } from "./documents.ts";
import { cleanText } from "./text.ts";

// Two rules that both match these transactions, by every condition but takes_from.
// `first` is the earlier rule in the list, which keeps them when both are in one ruleset.
export type Overlap = { first: string; second: string; transactions: Transaction[] };

// The cleanup is passed in only so a test can count it; the package exports overlapsOf.
export const overlapsWith =
  (clean: Clean) =>
  (rules: readonly Rule[], transactions: readonly Transaction[]): Overlap[] => {
    const compiled = rules.map((r) => compile(clean, r));
    // Keyed by first * rules.length + second, so the pairs sort in the order wanted.
    const shared = new Map<number, Transaction[]>();
    for (const t of transactions) {
      const texts = textsOf(clean, t);
      const matching: number[] = [];
      compiled.forEach((c, index) => {
        if (compiledMatches(c, t, texts)) matching.push(index);
      });
      for (let a = 0; a < matching.length; a++) {
        for (let b = a + 1; b < matching.length; b++) {
          const key = matching[a] * rules.length + matching[b];
          const list = shared.get(key);
          if (list === undefined) shared.set(key, [t]);
          else list.push(t);
        }
      }
    }
    return [...shared.entries()]
      .sort(([a], [b]) => a - b)
      .map(([key, list]) => ({
        first: rules[Math.floor(key / rules.length)].id,
        second: rules[key % rules.length].id,
        transactions: list,
      }));
  };

export const overlapsOf = overlapsWith(cleanText);
