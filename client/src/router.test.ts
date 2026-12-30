import assert from "node:assert/strict";
import { test } from "node:test";
import { placeOf, placeOfScreen, urlOf, withoutRule } from "./router.ts";
import type { Place, Screen } from "./router.ts";

// The place an address names, as the router reads it from `location`.
const at = (address: string): Place => {
  const url = new URL(address, "https://money.example");
  return placeOf(url.pathname, url.search, url.hash);
};

test("the first part of the path is the screen, and anything else is the inbox", () => {
  assert.deepEqual(at("/inbox"), { screen: "inbox" });
  assert.deepEqual(at("/categories"), { screen: "categories" });
  assert.deepEqual(at("/settings"), { screen: "settings" });
  assert.deepEqual(at("/transactions"), { screen: "transactions", rule: null });
  assert.deepEqual(at("/rules"), { screen: "rules", tab: null, rule: null });
  assert.deepEqual(at("/"), { screen: "inbox" });
  assert.deepEqual(at("/nope"), { screen: "inbox" });
  assert.deepEqual(at("/nope/rules"), { screen: "inbox" });
  assert.deepEqual(at("/categories/more"), { screen: "categories" });
});

test("/totals is the totals, with nothing else in its address", () => {
  assert.deepEqual(at("/totals"), { screen: "totals" });
  assert.deepEqual(at("/totals/2026-11"), { screen: "totals" });
  assert.deepEqual(at("/totals?month=2026-11"), { screen: "totals" });
  assert.equal(urlOf({ screen: "totals" }), "/totals");
  assert.deepEqual(at("/total"), { screen: "inbox" });
});

test("the wall chart has its own address, and nothing after it", () => {
  assert.deepEqual(at("/wall-chart"), { screen: "wall-chart" });
  assert.deepEqual(at("/wall-chart/2025"), { screen: "wall-chart" });
  assert.equal(urlOf({ screen: "wall-chart" }), "/wall-chart");
  assert.deepEqual(placeOfScreen("wall-chart"), { screen: "wall-chart" });
  assert.deepEqual(at("/wall"), { screen: "inbox" });
});

test("income has its own address, and nothing after it", () => {
  assert.deepEqual(at("/income"), { screen: "income" });
  assert.deepEqual(at("/income/2025-08"), { screen: "income" });
  assert.equal(urlOf({ screen: "income" }), "/income");
  assert.deepEqual(placeOfScreen("income"), { screen: "income" });
  assert.deepEqual(at("/incomes"), { screen: "inbox" });
});

test("a rules address names a tab, and a rule in it", () => {
  assert.deepEqual(at("/rules/between-us"), { screen: "rules", tab: "between-us", rule: null });
  assert.deepEqual(at("/rules/common"), { screen: "rules", tab: "common", rule: null });
  assert.deepEqual(at("/rules/date-ranges"), { screen: "rules", tab: "date-ranges", rule: null });
  assert.deepEqual(at("/rules/common/r-1"), { screen: "rules", tab: "common", rule: "r-1" });
  assert.deepEqual(at("/rules/date-ranges/r-2"), {
    screen: "rules",
    tab: "date-ranges",
    rule: "r-2",
  });
  assert.deepEqual(at("/rules/common/"), { screen: "rules", tab: "common", rule: null });
  assert.deepEqual(at("/rules/"), { screen: "rules", tab: null, rule: null });
});

test("an unknown tab is the rules screen with nothing named", () => {
  assert.deepEqual(at("/rules/everything"), { screen: "rules", tab: null, rule: null });
  assert.deepEqual(at("/rules/everything/r-1"), { screen: "rules", tab: null, rule: null });
});

test("a path longer than a tab and a rule names the tab alone", () => {
  assert.deepEqual(at("/rules/common/r-1/more"), { screen: "rules", tab: "common", rule: null });
});

test("a rule id with a slash in it goes there and back", () => {
  const place: Place = { screen: "rules", tab: "common", rule: "r/1 ü" };
  assert.equal(urlOf(place), "/rules/common/r%2F1%20%C3%BC");
  assert.deepEqual(at(urlOf(place)), place);
  const filtered: Place = { screen: "transactions", rule: "r/1&x=2" };
  assert.equal(urlOf(filtered), "/transactions?rule=r%2F1%26x%3D2");
  assert.deepEqual(at(urlOf(filtered)), filtered);
});

test("an id that cannot be read names no rule", () => {
  assert.deepEqual(at("/rules/common/%E0%A4%A"), { screen: "rules", tab: "common", rule: null });
});

test("the old /rules#<id> still names that rule, in no tab", () => {
  assert.deepEqual(at("/rules#r-1"), { screen: "rules", tab: null, rule: "r-1" });
  assert.deepEqual(at("/rules#r%2F1"), { screen: "rules", tab: null, rule: "r/1" });
  assert.deepEqual(at("/rules#"), { screen: "rules", tab: null, rule: null });
  // Only on /rules itself: a tab's address has the rule in its path.
  assert.deepEqual(at("/rules/common#r-1"), { screen: "rules", tab: "common", rule: null });
});

test("/transactions?rule=<id> names the rule, and every other parameter is passed over", () => {
  assert.deepEqual(at("/transactions?rule=r-1"), { screen: "transactions", rule: "r-1" });
  assert.deepEqual(at("/transactions?search=rent&rule=r-1&amount=12"), {
    screen: "transactions",
    rule: "r-1",
  });
  assert.deepEqual(at("/transactions?search=rent"), { screen: "transactions", rule: null });
  assert.deepEqual(at("/transactions?rule="), { screen: "transactions", rule: null });
  // On another screen the parameter means nothing.
  assert.deepEqual(at("/inbox?rule=r-1"), { screen: "inbox" });
});

test("every place is written as an address that reads back as it", () => {
  const places: Place[] = [
    { screen: "inbox" },
    { screen: "categories" },
    { screen: "totals" },
    { screen: "wall-chart" },
    { screen: "income" },
    { screen: "settings" },
    { screen: "transactions", rule: null },
    { screen: "transactions", rule: "r-1" },
    { screen: "rules", tab: null, rule: null },
    { screen: "rules", tab: "between-us", rule: null },
    { screen: "rules", tab: "common", rule: "r-1" },
    { screen: "rules", tab: "date-ranges", rule: "r-2" },
  ];
  for (const place of places) assert.deepEqual(at(urlOf(place)), place, urlOf(place));
});

test("the addresses, as written", () => {
  assert.equal(urlOf({ screen: "inbox" }), "/inbox");
  assert.equal(urlOf({ screen: "transactions", rule: null }), "/transactions");
  assert.equal(urlOf({ screen: "transactions", rule: "r-1" }), "/transactions?rule=r-1");
  assert.equal(urlOf({ screen: "rules", tab: null, rule: null }), "/rules");
  assert.equal(urlOf({ screen: "rules", tab: "between-us", rule: null }), "/rules/between-us");
  assert.equal(
    urlOf({ screen: "rules", tab: "date-ranges", rule: "r-2" }),
    "/rules/date-ranges/r-2",
  );
});

test("a rule with no tab is written under common, and nothing writes the old hash", () => {
  assert.equal(urlOf({ screen: "rules", tab: null, rule: "r-1" }), "/rules/common/r-1");
  assert.equal(urlOf(at("/rules#r-1")), "/rules/common/r-1");
});

test("the menu reaches each screen with nothing on it named", () => {
  const screens: Screen[] = [
    "inbox",
    "transactions",
    "rules",
    "categories",
    "totals",
    "wall-chart",
    "income",
    "settings",
  ];
  for (const screen of screens) {
    const place = placeOfScreen(screen);
    assert.equal(place.screen, screen);
    assert.deepEqual(at(urlOf(place)), place);
  }
  assert.equal(urlOf(placeOfScreen("rules")), "/rules");
  assert.equal(urlOf(placeOfScreen("transactions")), "/transactions");
});

test("without its rule, a place keeps its screen and its tab", () => {
  assert.deepEqual(withoutRule({ screen: "rules", tab: "date-ranges", rule: "r-2" }), {
    screen: "rules",
    tab: "date-ranges",
    rule: null,
  });
  assert.deepEqual(withoutRule({ screen: "transactions", rule: "r-1" }), {
    screen: "transactions",
    rule: null,
  });
  assert.deepEqual(withoutRule({ screen: "inbox" }), { screen: "inbox" });
});

test("the built-in rule's addresses go there and back", () => {
  const filtered: Place = { screen: "transactions", rule: "own-accounts" };
  assert.equal(urlOf(filtered), "/transactions?rule=own-accounts");
  assert.deepEqual(at(urlOf(filtered)), filtered);
  const named: Place = { screen: "rules", tab: "between-us", rule: "own-accounts" };
  assert.equal(urlOf(named), "/rules/between-us/own-accounts");
  assert.deepEqual(at(urlOf(named)), named);
});

test("trips has its own address, and a trip's id after it", () => {
  assert.deepEqual(at("/trips"), { screen: "trips" });
  assert.deepEqual(at("/trips/t-abcdefgh"), { screen: "trips", trip: "t-abcdefgh" });
  assert.equal(urlOf({ screen: "trips" }), "/trips");
  assert.equal(urlOf({ screen: "trips", trip: "t-abcdefgh" }), "/trips/t-abcdefgh");
  assert.deepEqual(at(urlOf({ screen: "trips", trip: "t-abcdefgh" })), {
    screen: "trips",
    trip: "t-abcdefgh",
  });
  assert.deepEqual(placeOfScreen("trips"), { screen: "trips" });
  assert.deepEqual(at("/trips/%"), { screen: "trips" });
  assert.deepEqual(withoutRule({ screen: "trips", trip: "t-abcdefgh" }), { screen: "trips" });
});

test("/transactions?trip=<id> names the trip, and a rule named beside it wins", () => {
  assert.deepEqual(at("/transactions?trip=t-spain2019"), {
    screen: "transactions",
    rule: null,
    trip: "t-spain2019",
  });
  assert.deepEqual(at("/transactions?trip="), { screen: "transactions", rule: null });
  assert.deepEqual(at("/transactions?rule=r-1&trip=t-spain2019"), {
    screen: "transactions",
    rule: "r-1",
  });
  const place: Place = { screen: "transactions", rule: null, trip: "t-a&b" };
  assert.equal(urlOf(place), "/transactions?trip=t-a%26b");
  assert.deepEqual(at(urlOf(place)), place);
  // On another screen the parameter means nothing.
  assert.deepEqual(at("/inbox?trip=t-spain2019"), { screen: "inbox" });
});

test("what recurs has its own address, and a cost's id after it", () => {
  assert.deepEqual(at("/what-recurs"), { screen: "what-recurs" });
  assert.deepEqual(at("/what-recurs/rc-abcdefgh"), { screen: "what-recurs", cost: "rc-abcdefgh" });
  assert.equal(urlOf({ screen: "what-recurs" }), "/what-recurs");
  assert.equal(urlOf({ screen: "what-recurs", cost: "rc-abcdefgh" }), "/what-recurs/rc-abcdefgh");
  assert.deepEqual(at(urlOf({ screen: "what-recurs", cost: "rc-abcdefgh" })), {
    screen: "what-recurs",
    cost: "rc-abcdefgh",
  });
  assert.deepEqual(placeOfScreen("what-recurs"), { screen: "what-recurs" });
  assert.deepEqual(at("/what-recurs/%"), { screen: "what-recurs" });
  assert.deepEqual(at("/what-recurs/rc-abcdefgh/more"), { screen: "what-recurs" });
  assert.deepEqual(withoutRule({ screen: "what-recurs", cost: "rc-abcdefgh" }), {
    screen: "what-recurs",
  });
});

test("a cost of What recurs the rows are the payments of, whole or one year, is in the address", () => {
  const whole: Place = { screen: "transactions", rule: null, recurs: { cost: "rc-abcdefgh" } };
  const year: Place = {
    screen: "transactions",
    rule: null,
    recurs: { cost: "rc-abcdefgh", year: 2024 },
  };
  assert.equal(urlOf(whole), "/transactions?recurs=rc-abcdefgh");
  assert.equal(urlOf(year), "/transactions?recurs=rc-abcdefgh&year=2024");
  assert.deepEqual(at(urlOf(whole)), whole);
  assert.deepEqual(at(urlOf(year)), year);
  // A year that is not four digits is not read; a rule or a trip named comes first.
  assert.deepEqual(at("/transactions?recurs=rc-abcdefgh&year=20x4"), whole);
  assert.deepEqual(at("/transactions?recurs=&year=2024"), { screen: "transactions", rule: null });
  assert.deepEqual(at("/transactions?recurs=rc-a&trip=t-b"), {
    screen: "transactions",
    rule: null,
    trip: "t-b",
  });
});

test("pots has its own address, and a pot's id after it", () => {
  assert.deepEqual(at("/pots"), { screen: "pots" });
  assert.deepEqual(at("/pots/pt-abcdefgh"), { screen: "pots", pot: "pt-abcdefgh" });
  assert.equal(urlOf({ screen: "pots" }), "/pots");
  assert.equal(urlOf({ screen: "pots", pot: "pt-abcdefgh" }), "/pots/pt-abcdefgh");
  assert.deepEqual(at(urlOf({ screen: "pots", pot: "pt-a/b" })), { screen: "pots", pot: "pt-a/b" });
  assert.deepEqual(placeOfScreen("pots"), { screen: "pots" });
  assert.deepEqual(at("/pots/%"), { screen: "pots" });
  assert.deepEqual(at("/pots/pt-abcdefgh/more"), { screen: "pots" });
  assert.deepEqual(withoutRule({ screen: "pots", pot: "pt-abcdefgh" }), { screen: "pots" });
});
