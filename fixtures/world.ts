// Which accounts the invented household has, and how each one reaches the archive.
// Two made-up banks. Everything here is invented; every IBAN has check digits 00.
import { createHash } from "node:crypto";

import type { Config, ImportFormat, PersonEntry } from "@money/shared";

import { hashPassword } from "../server/src/auth/password.ts";
import { iso, parts, utcDay } from "./dates.ts";

// A second bank is added on this day. The joint account, its savings and the card move to
// bnkb and their bnka accounts are closed; the personal accounts stay at bnka.
export const SWITCH = utcDay(2026, 4, 1);

export const ROLES = [
  "personal",
  "joint",
  "personal-savings",
  "joint-savings",
  "card",
  "second-personal",
  "second-savings",
  "tom",
] as const;
export type Role = (typeof ROLES)[number];

export type AccountKey =
  | "bnka-personal"
  | "bnka-joint"
  | "bnka-personal-savings"
  | "bnka-joint-savings"
  | "bnka-card"
  | "bnka-tom"
  | "bnkb-personal"
  | "bnkb-joint"
  | "bnkb-personal-savings"
  | "bnkb-joint-savings"
  | "bnkb-card";

type FormatKey = "account-export" | "card-export";

// `api`: fetched nightly from `firstSync`, reaching back to `from`.
// `history`: one export, imported once, covering everything up to HISTORY_UNTIL.
// `ongoing`: the API cannot reach this account, so it is exported every quarter.
// Neither: nothing reaches it, so the archive holds only the other sides of its transfers.
type Reach = {
  api?: { from: number; firstSync: number };
  import?: "history" | "ongoing";
};

export type AccountInfo = {
  bank: "bnka" | "bnkb";
  holder: string;
  iban?: string;
  import_id?: string;
  closed?: true;
  savings?: true;
  format: FormatKey;
  reach: Reach;
};

const SOLO = "M. Visser";
const TOM = "T. Bakker";
const JOINT = "M. Visser en/of T. Bakker";
const BNKA_API = { from: utcDay(2025, 1, 1), firstSync: utcDay(2025, 4, 1) };
const BNKB_API = { from: SWITCH, firstSync: SWITCH };
const ACCOUNT = "account-export";

export const ACCOUNTS: Record<AccountKey, AccountInfo> = {
  "bnka-personal": {
    bank: "bnka",
    holder: SOLO,
    iban: "NL00BNKA0000000001",
    format: ACCOUNT,
    reach: { api: BNKA_API, import: "history" },
  },
  "bnka-joint": {
    bank: "bnka",
    holder: JOINT,
    iban: "NL00BNKA0000000002",
    closed: true,
    format: ACCOUNT,
    reach: { api: BNKA_API, import: "history" },
  },
  "bnka-personal-savings": {
    bank: "bnka",
    holder: SOLO,
    iban: "NL00BNKA0000000003",
    savings: true,
    format: ACCOUNT,
    reach: { import: "ongoing" },
  },
  "bnka-joint-savings": {
    bank: "bnka",
    holder: JOINT,
    iban: "NL00BNKA0000000004",
    closed: true,
    savings: true,
    format: ACCOUNT,
    reach: { import: "ongoing" },
  },
  "bnka-card": {
    bank: "bnka",
    holder: JOINT,
    import_id: "1001",
    closed: true,
    format: "card-export",
    reach: { import: "ongoing" },
  },
  "bnka-tom": {
    bank: "bnka",
    holder: TOM,
    iban: "NL00BNKA0000000005",
    format: ACCOUNT,
    reach: { api: BNKA_API, import: "history" },
  },
  "bnkb-personal": {
    bank: "bnkb",
    holder: SOLO,
    iban: "NL00BNKB0000000001",
    format: ACCOUNT,
    reach: { api: BNKB_API },
  },
  "bnkb-joint": {
    bank: "bnkb",
    holder: JOINT,
    iban: "NL00BNKB0000000002",
    format: ACCOUNT,
    reach: { api: BNKB_API },
  },
  "bnkb-personal-savings": {
    bank: "bnkb",
    holder: SOLO,
    iban: "NL00BNKB0000000003",
    savings: true,
    format: ACCOUNT,
    reach: { import: "ongoing" },
  },
  "bnkb-joint-savings": {
    bank: "bnkb",
    holder: JOINT,
    iban: "NL00BNKB0000000004",
    savings: true,
    format: ACCOUNT,
    reach: {},
  },
  "bnkb-card": {
    bank: "bnkb",
    holder: JOINT,
    import_id: "2001",
    format: "card-export",
    reach: { import: "ongoing" },
  },
};

export const accountFor = (role: Role, day: number): AccountKey => {
  const atBnkb = day >= SWITCH;
  switch (role) {
    case "personal":
      return "bnka-personal";
    case "personal-savings":
      return "bnka-personal-savings";
    case "joint":
      return atBnkb ? "bnkb-joint" : "bnka-joint";
    case "joint-savings":
      return atBnkb ? "bnkb-joint-savings" : "bnka-joint-savings";
    case "card":
      return atBnkb ? "bnkb-card" : "bnka-card";
    case "second-personal":
      return "bnkb-personal";
    case "second-savings":
      return "bnkb-personal-savings";
    case "tom":
      return "bnka-tom";
  }
};

// Two made-up export formats. The first has a sequence number and a counterparty. The
// second, for cards, has neither a counterparty nor an IBAN.
export const FORMATS: Record<FormatKey, ImportFormat> = {
  "account-export": {
    delimiter: ";",
    encoding: "utf-8",
    account: { column: "Account" },
    id: { column: "Sequence" },
    date: { column: "Booked", format: "YYYY-MM-DD" },
    value_date: { column: "Value date", format: "YYYY-MM-DD" },
    amount: { column: "Amount", decimal: "," },
    currency: { column: "Currency" },
    counterparty_name: { column: "Counterparty" },
    counterparty_account: { column: "Counterparty account" },
    description: { columns: ["Text 1", "Text 2", "Text 3"] },
    code: { column: "Type" },
    original_amount: { column: "Original amount", decimal: "," },
    original_currency: { column: "Original currency" },
  },
  "card-export": {
    delimiter: ";",
    encoding: "utf-8",
    account: { column: "Card" },
    id: { column: "Reference" },
    date: { column: "Booked", format: "YYYY-MM-DD" },
    amount: { column: "Amount", decimal: "," },
    currency: { column: "Currency" },
    description: { columns: ["Text"] },
    original_amount: { column: "Original amount", decimal: "," },
    original_currency: { column: "Original currency" },
    // No counterparty column: the merchant is read from the padded text.
    counterparty_from_description: true,
  },
};

// The invented household's two people, with the passwords they type. Usernames are
// invented too; nothing here is, or resembles, a real credential.
export const PEOPLE = {
  mila: { username: "fx-mila-Qp2w9Lz7", password: "fixture password mila" },
  tom: { username: "fx-tom-Hk4r8Vn2", password: "fixture password tom" },
} as const;

// The salt is derived from the key, so the generator stays deterministic. Hashed once per
// process, however often the generator runs.
const saltFor = (key: string): Buffer =>
  createHash("sha256").update(`fixture salt ${key}`).digest().subarray(0, 16);

const hashedPeople: Record<string, PersonEntry> = Object.fromEntries(
  await Promise.all(
    Object.entries(PEOPLE).map(async ([key, person]): Promise<[string, PersonEntry]> => [
      key,
      { username: person.username, password: await hashPassword(person.password, saltFor(key)) },
    ]),
  ),
);

// Each person's own consent fetches their own account. The joint accounts, which both hold,
// are fetched through Mila's.
const consentOf = (holder: string): string => (holder === TOM ? "tom" : "mila");

const ownersOf = (holder: string): string[] =>
  holder === SOLO ? ["mila"] : holder === TOM ? ["tom"] : ["mila", "tom"];

export const CONFIG: Config = {
  banks: {
    bnka: { aspsp: { name: "Example Bank A", country: "NL" }, consents: ["mila", "tom"] },
    bnkb: { aspsp: { name: "Example Bank B", country: "NL" }, consents: ["mila"] },
  },
  people: hashedPeople,
  accounts: Object.fromEntries(
    Object.entries(ACCOUNTS).map(([key, account]) => [
      key,
      {
        bank: account.bank,
        ...(account.iban === undefined ? {} : { iban: account.iban }),
        ...(account.import_id === undefined ? {} : { import_id: account.import_id }),
        owners: ownersOf(account.holder),
        ...(account.closed === undefined ? {} : { closed: true }),
        ...(account.savings === undefined ? {} : { savings: true }),
        // Known by an IBAN, so import finds it, but only exports reach it.
        ...(account.iban !== undefined && account.reach.api === undefined ? { fetch: false } : {}),
        ...(account.iban !== undefined &&
        account.closed === undefined &&
        account.reach.api !== undefined
          ? { consent: consentOf(account.holder) }
          : {}),
      },
    ]),
  ),
  imports: FORMATS,
};

export const HISTORY_UNTIL = utcDay(2025, 3, 31);
const HISTORY_IMPORTED_AT = "2025-04-02T19:14:05Z";

// When the row for a transaction booked on `day` was imported, or null if it never was:
// either it falls after a one-off history export, or its quarter has not been exported yet.
export const importedAt = (account: AccountKey, day: number, lastNight: number): string | null => {
  const plan = ACCOUNTS[account].reach.import;
  if (plan === undefined) return null;
  if (day <= HISTORY_UNTIL) return HISTORY_IMPORTED_AT;
  if (plan === "history") return null;
  const { y, m } = parts(day);
  const nextQuarter = utcDay(y, Math.floor((m - 1) / 3) * 3 + 4, 1);
  return nextQuarter >= lastNight ? null : `${iso(nextQuarter)}T20:00:00Z`;
};
