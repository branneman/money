// The events a day can hold, and the builders that make them: a card payment, a direct
// debit, an iDEAL payment, a credit, a transfer between two of the household's own
// accounts. Shared by household.ts and freelance.ts. Everything here is invented.
import { dutchDate, pad } from "./dates.ts";
import { ACCOUNTS, accountFor } from "./world.ts";
import type { AccountKey, Role } from "./world.ts";

export type ExchangeRate = {
  unit_currency: string;
  exchange_rate: string;
  rate_type: string;
  contract_identification: string | null;
  instructed_amount: { currency: string; amount: string };
};

export const CITY = "UTRECHT";

export type Kind =
  "card" | "ideal" | "debit" | "transfer" | "standing" | "atm" | "fee" | "interest";

export const KINDS: Record<Kind, { description: string; code: string }> = {
  card: { description: "Betaalautomaat", code: "BEA" },
  ideal: { description: "iDEAL", code: "IDB" },
  debit: { description: "Incasso", code: "INC" },
  transfer: { description: "Overboeking", code: "OVB" },
  standing: { description: "Periodieke overboeking", code: "STO" },
  atm: { description: "Geldautomaat", code: "GEA" },
  fee: { description: "Kosten", code: "KST" },
  interest: { description: "Rente", code: "RNT" },
};

export type Event = {
  role: Role;
  // Set only where an event belongs to one specific account whatever the day.
  account?: AccountKey;
  kind: Kind;
  cents: number; // signed: negative is money leaving the account
  party: string | null;
  iban: string | null;
  remittance: string[];
  daysBeforeBooking?: number;
  exchange?: ExchangeRate;
  // Set on a purchase or a gift that happens once, such as the car, so the tests can find it.
  // It never reaches the archive.
  oneOff?: true;
};

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------

// FNV-1a. Used where a value must depend on a name or a date, not on how many random
// numbers were drawn before it.
export const hash = (text: string): number => {
  let h = 0x811c9dc5;
  for (const char of text) {
    h ^= char.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

export type Rng = {
  chance: (probability: number) => boolean;
  int: (min: number, max: number) => number;
  pick: <T>(items: readonly T[]) => T;
  cents: (minEuros: number, maxEuros: number) => number;
};

// mulberry32
export const makeRng = (seed: number): Rng => {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  return {
    chance: (probability) => next() < probability,
    int,
    pick: (items) => items[int(0, items.length - 1)],
    // Skewed low: most purchases are small, a few are large.
    cents: (minEuros, maxEuros) => {
      const u = next();
      return Math.round((minEuros + (maxEuros - minEuros) * u * u) * 100);
    },
  };
};

// ---------------------------------------------------------------------------
// Event builders
// ---------------------------------------------------------------------------

export const fakeIban = (name: string): string => {
  const banks = ["BNKC", "BNKD", "BNKE", "BNKF", "BNKG", "BNKH"];
  const h = hash(name);
  return `NL00${banks[h % banks.length]}${pad(h % 10_000_000_000, 10)}`;
};

export const clock = (r: Rng, fromHour: number, toHour: number): string =>
  `${pad(r.int(fromHour, toHour))}:${pad(r.int(0, 59))}`;

type CardOptions = { country?: string; city?: string; hours?: [number, number]; pas?: string };

export const card = (
  r: Rng,
  day: number,
  role: Role,
  terminal: string,
  cents: number,
  options: CardOptions = {},
): Event => {
  const daysBeforeBooking = r.chance(0.1) ? 1 : 0;
  const pas =
    options.pas ??
    (role === "personal"
      ? "003"
      : role === "second-personal"
        ? "004"
        : role === "tom"
          ? "005"
          : r.pick(["001", "001", "002"]));
  const [fromHour, toHour] = options.hours ?? [9, 20];
  return {
    role,
    kind: "card",
    cents: -cents,
    party: terminal,
    iban: null,
    remittance: [
      `${terminal} ${options.city ?? CITY} ${options.country ?? "NLD"}`,
      `Pasvolgnr ${pas} ${dutchDate(day - daysBeforeBooking)} ${clock(r, fromHour, toHour)}`,
    ],
    daysBeforeBooking,
  };
};

export const debit = (role: Role, creditor: string, cents: number, lines: string[]): Event => {
  const h = hash(`${creditor}:${role}`);
  return {
    role,
    kind: "debit",
    cents: -cents,
    party: creditor,
    iban: fakeIban(creditor),
    remittance: [
      ...lines,
      `Machtiging M${pad(h % 1_000_000_000, 9)}`,
      `Incassant NL${pad(h % 97)}ZZZ${pad(hash(creditor) % 100_000_000, 8)}0000`,
    ],
  };
};

export const ideal = (r: Rng, role: Role, shop: string, cents: number, lines: string[]): Event => ({
  role,
  kind: "ideal",
  cents: -cents,
  party: shop,
  iban: fakeIban(shop),
  remittance: [`${pad(r.int(0, 99_999_999), 8)} ${pad(r.int(0, 99_999_999), 8)}`, ...lines],
});

export const credit = (
  role: Role,
  kind: Kind,
  party: string,
  iban: string,
  cents: number,
  lines: string[],
): Event => ({ role, kind, cents, party, iban, remittance: lines });

// A transfer between two of the household's own accounts shows up twice, once on each.
export const internal = (
  day: number,
  from: Role,
  to: Role,
  kind: Kind,
  cents: number,
  lines: string[],
): Event[] => {
  const source = ACCOUNTS[accountFor(from, day)];
  const target = ACCOUNTS[accountFor(to, day)];
  return [
    {
      role: from,
      kind,
      cents: -cents,
      party: target.holder,
      iban: target.iban ?? null,
      remittance: lines,
    },
    {
      role: to,
      kind,
      cents,
      party: source.holder,
      iban: source.iban ?? null,
      remittance: lines,
    },
  ];
};

export const indexed = (baseCents: number, year: number, yearlyRate: number): number =>
  Math.round(baseCents * (1 + yearlyRate) ** (year - 2021));
