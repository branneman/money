// Where the address puts the Rules screen, worked out against the lens; the address a rule has;
// on a phone, which address's rule has its sheet open; and the address the screen settles on
// once it is drawn.
import type { Rule } from "@money/shared";

import { tabOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import type { Household } from "../household.ts";
import type { Place } from "../router.ts";
import { OWN_RULE_ID } from "./built-in.ts";

export type Resolved =
  // The tab to open, and the rule named in it, if any.
  | { kind: "here"; tab: Tab; rule: string | null }
  // The rule is in another of the person's lenses, which is shown instead.
  | { kind: "lens"; key: string };

// A lens's key and its rules.
export type LensRules = { key: string; rules: readonly Rule[] };

// A rule of the lens opens its own tab with it named, whatever tab the address gave, and so
// does the built-in rule, in Between us; a rule of another of the person's lenses shows that
// lens; a rule in none, or none named, gives the tab the address names, or Common, with nothing
// named.
export const resolveRules = (
  place: { tab: Tab | null; rule: string | null },
  lens: string,
  lenses: readonly LensRules[],
  household: Household,
): Resolved => {
  const id = place.rule;
  // Every lens has the built-in rule, in Between us.
  if (id === OWN_RULE_ID) return { kind: "here", tab: "between-us", rule: id };
  if (id !== null) {
    const own = lenses.find((l) => l.key === lens)?.rules.find((r) => r.id === id);
    if (own !== undefined) return { kind: "here", tab: tabOf(own, household), rule: id };
    const other = lenses.find((l) => l.key !== lens && l.rules.some((r) => r.id === id));
    if (other !== undefined) return { kind: "lens", key: other.key };
  }
  return { kind: "here", tab: place.tab ?? "common", rule: null };
};

// A rule's own place: its tab, with it named.
export const placeOfRule = (rule: Rule, household: Household): Place => ({
  screen: "rules",
  tab: tabOf(rule, household),
  rule: rule.id,
});

// On a phone, the address whose rule's sheet is open. An address reached while the screen is
// narrow, by a tap, a link or back, opens its rule's sheet. One carried over from a laptop's
// width does not when the screen narrows, and widening closes it, so no sheet ever opens
// that nobody asked for.
export type SheetSeen = {
  // The address last seen at a known width.
  key: string | null;
  // The address whose sheet is open, or null.
  open: string | null;
};

export const NOT_SEEN: SheetSeen = { key: null, open: null };

// The same object when nothing changed, so a screen can keep it in its state while drawing.
export const sheetSeen = (was: SheetSeen, key: string, wide: boolean | null): SheetSeen => {
  if (wide === null) return was;
  if (wide) return was.key === key && was.open === null ? was : { key, open: null };
  return was.key === key ? was : { key, open: key };
};

// The rules a phone's sheet has shown since it opened, oldest first, or none once it is
// closed. "Open <other>" reads another rule in the same sheet by changing the address of the
// sheet's own entry, so the entry under the sheet still names the rule it opened on. The same
// array when nothing changed.
export const sheetRules = (
  was: readonly string[],
  open: boolean,
  rule: string | null,
): readonly string[] => {
  if (!open) return was.length === 0 ? was : [];
  return rule === null || was.includes(rule) ? was : [...was, rule];
};

// What a phone's sheet that closes writes on the entry the browser is at: the tab alone, when
// that entry names a rule the sheet has shown. Back one step, or a close of the sheet's own,
// is at such an entry: the sheet's own names the rule it shows last, and the one under it the
// rule it opened on. Back can jump further, from the browser's history menu, to another screen
// or an older entry of Rules; that entry is left as it was, so null.
export const afterSheet = (here: Place, shown: readonly string[], tab: Tab): Place | null =>
  here.screen === "rules" && here.rule !== null && shown.includes(here.rule)
    ? { screen: "rules", tab, rule: null }
    : null;

// The address the screen settles on. On a laptop, the tab and the id of the rule read beside
// the list; on a phone, the tab and the rule whose sheet is open, which may be one just deleted
// whose sheet says so, or the tab alone. A tab of null is Common, unnamed, so a phone's
// `/rules` stays as it is.
export const settledPlace = (
  tab: Tab | null,
  wide: boolean,
  read: string | null,
  sheet: string | null,
): Place => ({ screen: "rules", tab, rule: wide ? read : sheet });
