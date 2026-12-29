import type { Source } from "../archive/record.ts";

export const GROUPS = [
  "fixed-costs",
  "day-to-day",
  "irregular",
  "between-us",
  "not-spending",
  "income",
] as const;
export type Group = (typeof GROUPS)[number];

export const UNCATEGORISED = "uncategorised";
export const CATEGORY_ID = /^c-[a-z0-9]{8,16}$/;
export const RULE_ID = /^r-[a-z0-9]{8,16}$/;
export const TRIP_ID = /^t-[a-z0-9]{8,16}$/;
export const RECURRING_COST_ID = /^rc-[a-z0-9]{8,16}$/;
export const DISMISSAL_ID = /^rd-[a-z0-9]{8,16}$/;

export type Category = {
  id: string;
  name: string;
  description: string;
  group: Group;
  deleted?: true;
  merged_into?: string;
};

export type CategoriesDocument = { version: number; categories: Category[] };

export type Match = {
  accounts?: string[];
  direction?: "in" | "out";
  counterparty_name?: string;
  counterparty_accounts?: string[];
  description?: string;
  amount_min?: number;
  amount_max?: number;
  date_from?: string;
  date_to?: string;
  counterparty_contains?: string[];
  description_contains?: string[];
  takes_from?: string[];
};

export type Rule = { id: string; name?: string; category: string; match: Match };
export type RulesDocument = { version: number; rules: Rule[] };

export type TransactionRef = { account: string; source: Source; id: string };
export type Override = { transaction: TransactionRef; category: string; by: string; at: string };
export type OverridesDocument = { version: number; overrides: Override[] };

export type OneOff = { transaction: TransactionRef; note?: string; by: string; at: string };
export type OneOffsDocument = { version: number; one_offs: OneOff[] };

export type Trip = {
  id: string;
  name: string;
  from: string;
  to: string;
  category: string;
  takes_from: string[];
  payments: TransactionRef[];
};
export type TripsDocument = { version: number; trips: Trip[] };

export const RHYTHMS = ["monthly", "quarterly", "half-yearly", "yearly"] as const;
export type Rhythm = (typeof RHYTHMS)[number];

export type CostOf = { series: TransactionRef[] } | { category: string } | { hand: true };
export type OwnAmount = { amount: number; rhythm: Rhythm; from?: string };
export type RecurringCost = {
  id: string;
  name: string;
  of: CostOf;
  basis: "latest" | "last-12" | "average" | "own";
  own?: OwnAmount;
  save: boolean;
};
export type Dismissal = { id: string; of: { series: TransactionRef[] } | { category: string } };
export type RecurringDocument = { version: number; costs: RecurringCost[]; dismissed: Dismissal[] };

export const EMPTY_CATEGORIES: CategoriesDocument = { version: 0, categories: [] };
export const EMPTY_RULES: RulesDocument = { version: 0, rules: [] };
export const EMPTY_OVERRIDES: OverridesDocument = { version: 0, overrides: [] };
export const EMPTY_ONE_OFFS: OneOffsDocument = { version: 0, one_offs: [] };
export const EMPTY_TRIPS: TripsDocument = { version: 0, trips: [] };
export const EMPTY_RECURRING: RecurringDocument = { version: 0, costs: [], dismissed: [] };
