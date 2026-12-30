import type { TransactionRef } from "../categories/documents.ts";

export const POT_ID = /^pt-[a-z0-9]{8,16}$/;
export const MOVE_ID = /^pm-[a-z0-9]{8,16}$/;
export const CHECK_ID = /^pc-[a-z0-9]{8,16}$/;

export type Pot = { id: string; name: string; kind: "irregular" | "own"; closed?: string };
// The most a pot is filled to is `upTo`; `month` is what it takes each month.
export type PlanEntry = { pot: string; month: number; upTo?: number };
export type Plan = { from: string; fill: PlanEntry[] };
// `from` and `to` are a pot's id, or null for Not in a pot.
export type Move = {
  id: string;
  date: string;
  from: string | null;
  to: string | null;
  amount: number;
  note?: string;
};
export type Share = { pot: string | null; amount: number };
export type Draw = { of: TransactionRef; from: Share[] };
export type Check = { id: string; account: string; date: string; balance: number };
export type PotsStart = { date: string; holds: Array<{ pot: string; amount: number }> };
export type PotsDocument = {
  version: number;
  start: PotsStart | null;
  pots: Pot[];
  plans: Plan[];
  moves: Move[];
  draws: Draw[];
  checks: Check[];
};

export const EMPTY_POTS: PotsDocument = {
  version: 0,
  start: null,
  pots: [],
  plans: [],
  moves: [],
  draws: [],
  checks: [],
};
