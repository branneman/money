// The address names the place: the screen, and on Rules the tab and the rule, on Transactions
// the rule it is filtered on. Places and rule ids only: nothing typed, no amount, date,
// account or category, ever reaches the address.
import { TABS } from "./data/bands.ts";
import type { Tab } from "./data/bands.ts";

export type Place =
  // tab null: the rule's own tab, or Common.
  | { screen: "rules"; tab: Tab | null; rule: string | null }
  | { screen: "transactions"; rule: string | null }
  // trip: the trip read, by id.
  | { screen: "trips"; trip?: string }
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

// The same place with no rule named, as a change of lens leaves it.
export const withoutRule = (place: Place): Place => {
  switch (place.screen) {
    case "rules":
      return { ...place, rule: null };
    case "transactions":
      return { ...place, rule: null };
    case "trips":
      return { screen: "trips" };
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
      const rule = new URLSearchParams(search).get("rule");
      return { screen, rule: rule === "" ? null : rule };
    }
    case "trips": {
      const trip = idOf(tab);
      return trip === null || rule !== undefined ? { screen } : { screen, trip };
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
      return place.rule === null
        ? "/transactions"
        : `/transactions?rule=${encodeURIComponent(place.rule)}`;
    case "trips":
      return place.trip === undefined ? "/trips" : `/trips/${encodeURIComponent(place.trip)}`;
    default:
      return `/${place.screen}`;
  }
};
