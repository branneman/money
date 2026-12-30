// The address names the place: the screen, and on Rules the tab and the rule, on Transactions
// the rule or trip it is filtered on. Places and rule and trip ids only: nothing typed, no amount, date,
// account or category, ever reaches the address.
import { TABS } from "./data/bands.ts";
import type { Tab } from "./data/bands.ts";

export type RecursPlace = { cost: string; year?: number };

export type Place =
  // tab null: the rule's own tab, or Common.
  | { screen: "rules"; tab: Tab | null; rule: string | null }
  // rule: the rule the rows are filtered on; trip: the trip they are, when no rule is named.
  // recurs: the cost of What recurs they are the payments of, and one year of it, when no rule
  // or trip is named.
  | { screen: "transactions"; rule: string | null; trip?: string; recurs?: RecursPlace }
  // trip: the trip read, by id.
  | { screen: "trips"; trip?: string }
  // cost: the cost read, by id.
  | { screen: "what-recurs"; cost?: string }
  // pot: the pot read, by id.
  | { screen: "pots"; pot?: string }
  | { screen: "inbox" | "categories" | "totals" | "wall-chart" | "income" | "settings" };

export type Screen = Place["screen"];

// A screen as the menu reaches it, with nothing on it named.
export const placeOfScreen = (screen: Screen): Place => {
  switch (screen) {
    case "rules":
      return { screen, tab: null, rule: null };
    case "transactions":
      return { screen, rule: null };
    default:
      return { screen };
  }
};

// The same place with no rule or trip named, as a change of lens leaves it.
export const withoutRule = (place: Place): Place => {
  switch (place.screen) {
    case "rules":
      return { ...place, rule: null };
    case "transactions":
      return { screen: "transactions", rule: null };
    case "trips":
      return { screen: "trips" };
    case "what-recurs":
      return { screen: "what-recurs" };
    case "pots":
      return { screen: "pots" };
    default:
      return place;
  }
};

const tabNamed = (segment: string | undefined): Tab | null =>
  TABS.find((tab) => tab === segment) ?? null;

// A rule id as the address holds it. One that cannot be read, a stray % typed into the
// address, names no rule, as an unknown id does.
const idOf = (encoded: string | undefined): string | null => {
  if (encoded === undefined || encoded === "") return null;
  try {
    return decodeURIComponent(encoded);
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
};

// The first part of the path is the screen, and anything unknown is the inbox. `/rules#<id>`
// is the address an older page made for a rule, and is still read.
export const placeOf = (pathname: string, search: string, hash: string): Place => {
  const [, screen, tab, rule, ...rest] = pathname.split("/");
  switch (screen) {
    case "rules": {
      if (tab === undefined || tab === "") {
        return { screen, tab: null, rule: idOf(hash.slice(1)) };
      }
      const named = tabNamed(tab);
      if (named === null) return { screen, tab: null, rule: null };
      return { screen, tab: named, rule: rest.length === 0 ? idOf(rule) : null };
    }
    case "transactions": {
      const params = new URLSearchParams(search);
      const rule = params.get("rule");
      const trip = params.get("trip");
      if (rule !== null && rule !== "") return { screen, rule };
      if (trip !== null && trip !== "") return { screen, rule: null, trip };
      const cost = params.get("recurs");
      if (cost === null || cost === "") return { screen, rule: null };
      const year = params.get("year");
      return year !== null && /^\d{4}$/.test(year)
        ? { screen, rule: null, recurs: { cost, year: Number(year) } }
        : { screen, rule: null, recurs: { cost } };
    }
    case "trips": {
      const trip = idOf(tab);
      return trip === null || rule !== undefined ? { screen } : { screen, trip };
    }
    case "what-recurs": {
      const cost = idOf(tab);
      return cost === null || rule !== undefined ? { screen } : { screen, cost };
    }
    case "pots": {
      const pot = idOf(tab);
      return pot === null || rule !== undefined ? { screen } : { screen, pot };
    }
    case "categories":
    case "totals":
    case "wall-chart":
    case "income":
    case "settings":
      return { screen };
    default:
      return { screen: "inbox" };
  }
};

export const urlOf = (place: Place): string => {
  switch (place.screen) {
    case "rules":
      if (place.rule === null) return place.tab === null ? "/rules" : `/rules/${place.tab}`;
      return `/rules/${place.tab ?? "common"}/${encodeURIComponent(place.rule)}`;
    case "transactions":
      if (place.rule !== null) return `/transactions?rule=${encodeURIComponent(place.rule)}`;
      if (place.trip !== undefined) return `/transactions?trip=${encodeURIComponent(place.trip)}`;
      if (place.recurs === undefined) return "/transactions";
      return place.recurs.year === undefined
        ? `/transactions?recurs=${encodeURIComponent(place.recurs.cost)}`
        : `/transactions?recurs=${encodeURIComponent(place.recurs.cost)}&year=${place.recurs.year}`;
    case "trips":
      return place.trip === undefined ? "/trips" : `/trips/${encodeURIComponent(place.trip)}`;
    case "what-recurs":
      return place.cost === undefined
        ? "/what-recurs"
        : `/what-recurs/${encodeURIComponent(place.cost)}`;
    case "pots":
      return place.pot === undefined ? "/pots" : `/pots/${encodeURIComponent(place.pot)}`;
    default:
      return `/${place.screen}`;
  }
};
