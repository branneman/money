// Where a rule or a trip named by an arriving address is, among the person's lenses: in the one shown, in
// another of theirs, which is then shown, or in none, in which case it is dropped.
import { isBuiltIn } from "../rules/built-in.ts";
import type { LensRules } from "../rules/place.ts";

export type Arrival = { kind: "here" } | { kind: "lens"; key: string } | { kind: "none" };

export const arrivalOf = (rule: string, lens: string, lenses: readonly LensRules[]): Arrival => {
  if (isBuiltIn(rule))
    return lenses.some((l) => l.key === lens) ? { kind: "here" } : { kind: "none" };
  const has = (l: LensRules): boolean => l.rules.some((r) => r.id === rule);
  if (lenses.some((l) => l.key === lens && has(l))) return { kind: "here" };
  const other = lenses.find((l) => l.key !== lens && has(l));
  return other === undefined ? { kind: "none" } : { kind: "lens", key: other.key };
};

// Where a trip named by an arriving address is, as a rule is.
export const tripArrivalOf = (
  trip: string,
  lens: string,
  lenses: readonly { key: string; trips: readonly { id: string }[] }[],
): Arrival => {
  const has = (l: { trips: readonly { id: string }[] }): boolean =>
    l.trips.some((t) => t.id === trip);
  if (lenses.some((l) => l.key === lens && has(l))) return { kind: "here" };
  const other = lenses.find((l) => l.key !== lens && has(l));
  return other === undefined ? { kind: "none" } : { kind: "lens", key: other.key };
};
