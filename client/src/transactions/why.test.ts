import assert from "node:assert/strict";
import { test } from "node:test";
import { UNCATEGORISED } from "@money/shared";
import type { Categorised, Category, Rule, Transaction, Trip } from "@money/shared";
import { sheetCopy, tripsCopy } from "../copy.ts";
import type { Row } from "./query.ts";
import { actionsOf, explain, takenOver } from "./why.ts";

const category = (id: string, name: string): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
});
const categories = [category("c-groceries", "Groceries"), category("c-holidays", "Holidays")];
const rules: Rule[] = [
  {
    id: "r-rent",
    name: "The rent",
    category: "c-holidays",
    match: { description_contains: ["rent"] },
  },
  { id: "r-shop", category: "c-groceries", match: { counterparty_contains: ["shop"] } },
];
const transaction = {
  account: "joint",
  source: "api",
  id: "1",
  date: "2025-07-14",
  amount: -1250,
  currency: "EUR",
  counterparty_name: "Corner Shop",
  description: "card payment",
} as Transaction;
const row = (categorised: Categorised): Row => ({ oneOff: null, transaction, categorised });

test("by hand: who, the day, and what the rules would give without it, by which rule", () => {
  const why = explain(
    row({
      own: false,
      category: "c-holidays",
      why: { kind: "hand", by: "mila", at: "2026-12-02T20:14:05Z" },
    }),
    rules,
    categories,
    [],
  );
  assert.deepEqual(why, {
    kind: "hand",
    by: "mila",
    day: "2026-12-02",
    // An unnamed rule is called by its category, as the Rules screen calls it.
    without: { category: "c-groceries", rule: "Groceries", trip: null },
    addedTo: null,
  });
});

test("by hand, with no rule that would take it", () => {
  const why = explain(
    row({
      own: false,
      category: "c-holidays",
      why: { kind: "hand", by: "tom", at: "2026-01-05T08:00:00Z" },
    }),
    [],
    categories,
    [],
  );
  assert.deepEqual(why, {
    kind: "hand",
    by: "tom",
    day: "2026-01-05",
    without: { category: null, rule: null, trip: null },
    addedTo: null,
  });
});

test("by a rule: the rule, and its title rather than its place in the list", () => {
  const why = explain(
    row({ own: false, category: "c-groceries", why: { kind: "rule", ruleId: "r-shop", index: 1 } }),
    rules,
    categories,
    [],
  );
  assert.deepEqual(why, { kind: "rule", rule: rules[1], title: "Groceries" });
  const named = explain(
    row({ own: false, category: "c-holidays", why: { kind: "rule", ruleId: "r-rent", index: 0 } }),
    rules,
    categories,
    [],
  );
  assert.equal(named.kind === "rule" && named.title, "The rent");
});

test("the sheet's words name the rule by its title", () => {
  assert.equal(
    sheetCopy.byRule("Groceries", 'counterparty contains "shop"'),
    'By Groceries: counterparty contains "shop".',
  );
  assert.equal(
    sheetCopy.without("Groceries", sheetCopy.withoutRule("Groceries")),
    "Without it: Groceries, by Groceries.",
  );
});

test("a rule that is not where the categorising said is a bug", () => {
  assert.throws(() =>
    explain(
      row({
        own: false,
        category: "c-groceries",
        why: { kind: "rule", ruleId: "r-shop", index: 0 },
      }),
      rules,
      categories,
      [],
    ),
  );
});

test("nothing matched", () => {
  assert.deepEqual(
    explain(row({ own: false, category: null, why: { kind: "none" } }), rules, categories, []),
    {
      kind: "none",
    },
  );
});

test("between own accounts, though an override is stored on it", () => {
  assert.deepEqual(explain(row({ own: true }), rules, categories, []), { kind: "own" });
});

test("the sheet offers no category by hand on a transfer between own accounts", () => {
  assert.deepEqual(actionsOf({ kind: "own" }), {
    byHand: false,
    backToRule: false,
    openRule: null,
  });
  assert.deepEqual(actionsOf({ kind: "none" }), {
    byHand: true,
    backToRule: false,
    openRule: null,
  });
  const hand = explain(
    row({
      own: false,
      category: "c-holidays",
      why: { kind: "hand", by: "mila", at: "2026-12-02T20:14:05Z" },
    }),
    rules,
    categories,
    [],
  );
  assert.deepEqual(actionsOf(hand), { byHand: true, backToRule: true, openRule: null });
  const byRule = explain(
    row({ own: false, category: "c-groceries", why: { kind: "rule", ruleId: "r-shop", index: 1 } }),
    rules,
    categories,
    [],
  );
  assert.deepEqual(actionsOf(byRule), { byHand: true, backToRule: false, openRule: rules[1] });
});

const spain: Trip = {
  id: "t-spain2019",
  name: "Spain, summer 2019",
  from: "2025-07-10",
  to: "2025-07-20",
  category: "c-holidays",
  takes_from: ["c-groceries", "uncategorised"],
  payments: [],
};

test("by a trip: added to it, or on its days", () => {
  const added = explain(
    row({
      own: false,
      category: "c-holidays",
      why: { kind: "trip", tripId: spain.id, added: true, below: null },
    }),
    rules,
    categories,
    [spain],
  );
  assert.deepEqual(added, { kind: "trip", trip: spain, added: true });
  const onItsDays = explain(
    row({
      own: false,
      category: "c-holidays",
      why: { kind: "trip", tripId: spain.id, added: false, below: "c-groceries" },
    }),
    rules,
    categories,
    [spain],
  );
  assert.deepEqual(onItsDays, { kind: "trip", trip: spain, added: false });
  assert.deepEqual(actionsOf(onItsDays), { byHand: true, backToRule: false, openRule: null });
});

test("a trip that is not there is a bug", () => {
  assert.throws(() =>
    explain(
      row({
        own: false,
        category: "c-holidays",
        why: { kind: "trip", tripId: spain.id, added: true, below: null },
      }),
      rules,
      categories,
      [],
    ),
  );
});

test("the sheet's words name the trip", () => {
  assert.equal(sheetCopy.byTripAdded("Spain, summer 2019"), "Added to trip Spain, summer 2019.");
  assert.equal(
    sheetCopy.byTripDays(
      "Spain, summer 2019",
      { first: "20 Jul", last: "2 Aug 2019", single: false },
      ["Groceries", "Eating out", "Transport", "uncategorised"],
    ),
    "By trip Spain, summer 2019: from 20 Jul to 2 Aug 2019, taking over Groceries, Eating out, Transport and uncategorised.",
  );
  assert.equal(
    sheetCopy.byTripDays("Spain", { first: "20 Jul", last: "2 Aug 2019", single: false }, [
      "Groceries",
    ]),
    "By trip Spain: from 20 Jul to 2 Aug 2019, taking over Groceries.",
  );
  assert.equal(
    sheetCopy.without("Holidays", sheetCopy.withoutTrip("Spain, summer 2019")),
    "Without it: Holidays, by trip Spain, summer 2019.",
  );
});

test("by hand on a payment added to a trip: the trip would take it, and does not count it", () => {
  const inSpain = { ...spain, payments: [{ account: "joint", source: "api" as const, id: "1" }] };
  const why = explain(
    row({
      own: false,
      category: "c-groceries",
      why: { kind: "hand", by: "mila", at: "2026-12-02T20:14:05Z" },
    }),
    rules,
    categories,
    [inSpain],
  );
  assert.deepEqual(why, {
    kind: "hand",
    by: "mila",
    day: "2026-12-02",
    without: { category: "c-holidays", rule: null, trip: "Spain, summer 2019" },
    addedTo: "Spain, summer 2019",
  });
  assert.equal(
    sheetCopy.handInTrip("Spain, summer 2019"),
    "Added to Spain, summer 2019, but its category is set by hand, so the trip does not count it.",
  );
});

test("a trip's days name uncategorised in lower case, in the middle of the sentence", () => {
  const names = new Map([
    ["c-groceries", "Groceries"],
    [UNCATEGORISED, "Uncategorised"],
  ]);
  assert.deepEqual(takenOver(["c-groceries", UNCATEGORISED], names), [
    "Groceries",
    "uncategorised",
  ]);
  assert.equal(
    sheetCopy.byTripDays(
      "Spain",
      { first: "20 Jul", last: "2 Aug 2019", single: false },
      takenOver(["c-groceries", UNCATEGORISED], names),
    ),
    "By trip Spain: from 20 Jul to 2 Aug 2019, taking over Groceries and uncategorised.",
  );
});

test("one day is said as on that day, and the Trips line is capitalised by its own words", () => {
  const day = { first: "11 Oct", last: "11 Oct 2025", single: true };
  assert.equal(
    sheetCopy.byTripDays("Spain", day, ["Groceries"]),
    "By trip Spain: on 11 Oct 2025, taking over Groceries.",
  );
  assert.equal(tripsCopy.dates(day), "On 11 Oct 2025.");
  assert.equal(
    tripsCopy.dates({ first: "28 Dec 2025", last: "3 Jan 2026", single: false }),
    "From 28 Dec 2025 to 3 Jan 2026.",
  );
});
