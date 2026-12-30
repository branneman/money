import { transactionKey } from "../categories/recurring.ts";
import { replaceOrAdd } from "../categories/shapes.ts";
import type { Draw, Plan, PotsDocument } from "./document.ts";
import type { PotsChange } from "./validate.ts";

const withPlan = (plans: readonly Plan[], plan: Plan | undefined): Plan[] => {
  if (plan === undefined) return [...plans];
  return [...plans.filter((stored) => stored.from !== plan.from), plan].sort((a, b) =>
    a.from < b.from ? -1 : a.from > b.from ? 1 : 0,
  );
};

const drawsAfter = (
  stored: readonly Draw[],
  put: readonly Draw[],
  drop: readonly string[],
): Draw[] => {
  const incoming = new Map(put.map((draw) => [transactionKey(draw.of), draw]));
  const dropped = new Set(drop);
  const kept = stored
    .filter((draw) => !dropped.has(transactionKey(draw.of)))
    .map((draw) => incoming.get(transactionKey(draw.of)) ?? draw);
  const present = new Set(kept.map((draw) => transactionKey(draw.of)));
  return [...kept, ...put.filter((draw) => !present.has(transactionKey(draw.of)))];
};

// Puts replace by id (a draw by its `of`) in the stored place or are added last, removes drop,
// the plan replaces the one with the same `from` or goes in month order, and `start` sets the
// start. The server sets the version.
export const applyPotsChange = (
  stored: PotsDocument,
  change: PotsChange,
): Omit<PotsDocument, "version"> => ({
  start: change.start ?? stored.start,
  pots: replaceOrAdd(stored.pots, change.put?.pots ?? [], []),
  plans: withPlan(stored.plans, change.plan),
  moves: replaceOrAdd(stored.moves, change.put?.moves ?? [], change.remove?.moves ?? []),
  draws: drawsAfter(
    stored.draws,
    change.put?.draws ?? [],
    (change.remove?.draws ?? []).map(transactionKey),
  ),
  checks: replaceOrAdd(stored.checks, change.put?.checks ?? [], change.remove?.checks ?? []),
});
