import { patternProblem } from "../archive/counterparty.ts";
import { ACCOUNT_KEY } from "../archive/record.ts";
import { CURRENCY_CODE } from "../util/amounts.ts";
import { DATE_FORMATS } from "../util/dates.ts";
import type { DateFormat } from "../util/dates.ts";
import { isObject, isText } from "../util/guards.ts";
import { plainIban } from "../util/iban.ts";

export const ENCODINGS = ["utf-8", "windows-1252", "iso-8859-15"] as const;

export type Column = { column: string };
export type DateColumn = { column: string; format: DateFormat };
export type AmountColumn = { column: string; decimal: "." | ","; thousands?: "." | "," };
// The identifier is a column's cell, or a hash of the listed columns' cells.
export type IdField = Column | { hash: string[] };
// The currency is a column's cell, or one value for every row.
export type CurrencyField = Column | { value: string };
// An unsigned amount takes its sign from this column, which holds one of the two values.
export type SignColumn = { column: string; negative: string; positive: string };

// Where a source that gives no counterparty may read one from the description: `true` for
// the default pattern, or a pattern of its own with one capturing group.
export type CounterpartyFallback = true | { pattern: string };

export type ImportFormat = {
  delimiter: string;
  encoding: (typeof ENCODINGS)[number];
  account: Column;
  id: IdField;
  date: DateColumn;
  amount: AmountColumn;
  currency: CurrencyField;
  sign?: SignColumn;
  value_date?: DateColumn;
  counterparty_name?: Column;
  counterparty_account?: Column;
  description?: { columns: string[] };
  code?: Column;
  original_amount?: AmountColumn;
  original_currency?: Column;
  counterparty_from_description?: CounterpartyFallback;
};

// A bank, and the consents given at it: one per person who logs in there.
export type Bank = {
  aspsp: { name: string; country: string };
  consents?: string[];
  counterparty_from_description?: CounterpartyFallback;
};

export type Account = {
  bank: string;
  iban?: string;
  import_id?: string;
  closed?: boolean;
  fetch?: boolean;
  // A savings account: what moves to it from the other accounts is counted as moved to savings.
  savings?: boolean;
  // The consent of its bank that the account is fetched through.
  consent?: string;
  owners?: string[];
};

// Whether the sync asks the API for the account: open, known by an IBAN, and not left out
// with `fetch: false`, as an account the API cannot reach is.
export const isFetched = (account: {
  iban?: unknown;
  closed?: unknown;
  fetch?: unknown;
}): boolean => account.iban !== undefined && account.closed !== true && account.fetch !== false;

export type PersonEntry = { username: string; password: string };

export type Config = {
  banks: Record<string, Bank>;
  accounts: Record<string, Account>;
  people?: Record<string, PersonEntry>;
  imports: Record<string, ImportFormat>;
};

export type ConfigResult = { ok: true; config: Config } | { ok: false; problems: string[] };

const isColumn = (value: unknown): value is Record<string, unknown> =>
  isObject(value) && isText(value.column);

// A field name that may be repeated in a message: letters and underscores only, so it can
// never be an account number typed where a field belongs.
const FIELD_NAME = /^[a-z][a-z_]*$/;

// One problem for each key of `value` that is not in `known`.
const unknownFields = (
  value: Record<string, unknown>,
  known: readonly string[],
  kind = "field",
): string[] =>
  Object.keys(value)
    .filter((key) => !known.includes(key))
    .map((key) =>
      FIELD_NAME.test(key)
        ? `${key} is not a ${kind} the configuration knows`
        : `holds a ${kind} the configuration does not know`,
    );

const SINGLE_COLUMNS = [
  "account",
  "id",
  "date",
  "amount",
  "currency",
  "value_date",
  "counterparty_name",
  "counterparty_account",
  "code",
  "original_amount",
  "original_currency",
] as const;

const FORMAT_FIELDS = [
  "delimiter",
  "encoding",
  ...SINGLE_COLUMNS,
  "sign",
  "description",
  "counterparty_from_description",
];

// counterparty_from_description, on a bank or a format: absent, true, or one pattern. A
// problem never repeats the pattern, which could hold anything.
const fallbackProblems = (value: unknown): string[] => {
  const field = "counterparty_from_description";
  if (value === undefined || value === true) return [];
  if (!isObject(value) || typeof value.pattern !== "string") {
    return [`${field} must be true or name a pattern`];
  }
  const problems = unknownFields(value, ["pattern"]).map((problem) => `${field}: ${problem}`);
  const problem = patternProblem(value.pattern);
  if (problem !== null) problems.push(`${field}.pattern ${problem}`);
  return problems;
};

// The columns one field reads: none for a fixed currency, one for each hashed column.
const columnsOf = (
  field: string,
  named: ImportFormat[(typeof SINGLE_COLUMNS)[number]],
): [string, string][] => {
  if (named === undefined || "value" in named) return [];
  if ("hash" in named) {
    return named.hash.map((column, index): [string, string] => [
      `${field}, column ${index + 1}`,
      column,
    ]);
  }
  return [[field, named.column]];
};

// Every column a format reads, with the field that reads it. The sign follows the amount.
export const namedColumns = (format: ImportFormat): [field: string, column: string][] => [
  ...SINGLE_COLUMNS.flatMap((field): [string, string][] => [
    ...columnsOf(field, format[field]),
    ...(field === "amount" && format.sign !== undefined
      ? [["sign", format.sign.column] as [string, string]]
      : []),
  ]),
  ...(format.description?.columns ?? []).map((column, index): [string, string] => [
    `description, column ${index + 1}`,
    column,
  ]),
];

const formatProblems = (format: unknown): string[] => {
  if (!isObject(format)) return ["is not an object"];
  const problems: string[] = unknownFields(format, FORMAT_FIELDS);
  const within = (name: string, value: Record<string, unknown>, known: readonly string[]): void => {
    problems.push(...unknownFields(value, known).map((problem) => `${name}: ${problem}`));
  };
  const column = (name: string, required: boolean): void => {
    const value = format[name];
    if (value === undefined && !required) return;
    if (!isColumn(value)) problems.push(`${name} must name a column`);
    else within(name, value, ["column"]);
  };
  const dated = (name: string, required: boolean): void => {
    const value = format[name];
    if (value === undefined && !required) return;
    if (!isColumn(value)) problems.push(`${name} must name a column`);
    else {
      within(name, value, ["column", "format"]);
      if (!isText(value.format) || !Object.hasOwn(DATE_FORMATS, value.format)) {
        problems.push(`${name}.format must be one of ${Object.keys(DATE_FORMATS).join(", ")}`);
      }
    }
  };
  const amount = (name: string, required: boolean): void => {
    const value = format[name];
    if (value === undefined && !required) return;
    if (!isColumn(value)) problems.push(`${name} must name a column`);
    else {
      within(name, value, ["column", "decimal", "thousands"]);
      if (value.decimal !== "." && value.decimal !== ",") {
        problems.push(`${name}.decimal must be a point or a comma`);
      }
      if (value.thousands !== undefined) {
        if (value.thousands !== "." && value.thousands !== ",") {
          problems.push(`${name}.thousands must be a point or a comma`);
        } else if (value.thousands === value.decimal) {
          problems.push(`${name}.thousands must differ from ${name}.decimal`);
        }
      }
    }
  };

  if (typeof format.delimiter !== "string" || format.delimiter.length !== 1) {
    problems.push("delimiter must be a single character");
  } else if (['"', "\r", "\n"].includes(format.delimiter)) {
    problems.push("delimiter may not be a double quote or a line ending");
  }
  if (!ENCODINGS.includes(format.encoding as (typeof ENCODINGS)[number])) {
    problems.push(`encoding must be one of ${ENCODINGS.join(", ")}`);
  }
  // Exactly one of two keys: `column`, or the other shape's key.
  const oneOf = (value: unknown, other: string): value is Record<string, unknown> =>
    isObject(value) && Object.hasOwn(value, "column") !== Object.hasOwn(value, other);
  const id = (): void => {
    const value = format.id;
    if (!oneOf(value, "hash")) problems.push("id must name a column or list columns to hash");
    else if (Object.hasOwn(value, "column")) column("id", true);
    else {
      within("id", value, ["hash"]);
      if (!Array.isArray(value.hash) || value.hash.length === 0 || !value.hash.every(isText)) {
        problems.push("id.hash must list at least one column");
      } else if (new Set(value.hash).size !== value.hash.length) {
        problems.push("id.hash names a column twice");
      }
    }
  };
  const currency = (): void => {
    const value = format.currency;
    if (!oneOf(value, "value")) problems.push("currency must name a column or a value");
    else if (Object.hasOwn(value, "column")) column("currency", true);
    else {
      within("currency", value, ["value"]);
      if (typeof value.value !== "string" || !CURRENCY_CODE.test(value.value)) {
        problems.push("currency.value must be three capital letters");
      }
    }
  };
  const sign = (): void => {
    const value = format.sign;
    if (value === undefined) return;
    if (!isObject(value)) {
      problems.push("sign must name a column, a negative and a positive value");
      return;
    }
    within("sign", value, ["column", "negative", "positive"]);
    if (!isText(value.column) || !isText(value.negative) || !isText(value.positive)) {
      problems.push("sign must name a column, a negative and a positive value");
    } else if (value.negative === value.positive) {
      problems.push("sign.negative must differ from sign.positive");
    }
  };

  column("account", true);
  id();
  dated("date", true);
  amount("amount", true);
  sign();
  currency();
  dated("value_date", false);
  column("counterparty_name", false);
  column("counterparty_account", false);
  column("code", false);
  amount("original_amount", false);
  column("original_currency", false);
  if (format.description !== undefined) {
    const columns = isObject(format.description) ? format.description.columns : undefined;
    if (!Array.isArray(columns) || columns.length === 0 || !columns.every(isText)) {
      problems.push("description must list at least one column");
    } else if (isObject(format.description)) {
      within("description", format.description, ["columns"]);
    }
  }
  problems.push(...fallbackProblems(format.counterparty_from_description));
  if (problems.length > 0) return problems;

  // Identifiers appear in messages, so the identifier may be nothing else the format reads.
  // A hash repeats none of its cells, so a hashed identifier may share its columns.
  const sound = format as unknown as ImportFormat;
  if (!("column" in sound.id)) return [];
  const idColumn = sound.id.column;
  return namedColumns(sound)
    .filter(([field, name]) => field !== "id" && name === idColumn)
    .map(([field]) => `id names the same column as ${field}`);
};

// Names an entry by its key only when the key is well formed. A malformed key may be
// anything a person pasted, so it is named by position instead.
const labelOf = (section: string, key: string, index: number): string =>
  ACCOUNT_KEY.test(key) ? `${section}.${key}` : `${section}, entry ${index + 1}`;

const keyProblem = (label: string, key: string): string[] =>
  ACCOUNT_KEY.test(key) ? [] : [`${label}: the key may hold only a-z, 0-9 and -`];

// A person's key is a first name, so it and the username never appear in a message: a
// person is named by position. The password format is the server's check, not this one's.
const PERSON_KEY = /^[a-z][a-z0-9-]*$/;
const USERNAME = /^[A-Za-z0-9._-]{1,64}$/;

const peopleProblems = (people: Record<string, unknown>): string[] => {
  const problems: string[] = [];
  const usernames = new Map<string, number>();
  for (const [index, [key, person]] of Object.entries(people).entries()) {
    const at = `people, entry ${index + 1}`;
    if (!PERSON_KEY.test(key)) {
      problems.push(`${at}: the key may hold only a-z, 0-9 and -, and starts with a letter`);
    }
    if (!isObject(person)) {
      problems.push(`${at}: is not an object`);
      continue;
    }
    problems.push(
      ...unknownFields(person, ["username", "password"]).map((problem) => `${at}: ${problem}`),
    );
    if (!isText(person.username) || !USERNAME.test(person.username)) {
      problems.push(`${at}: username must be 1 to 64 characters of letters, digits, - _ and .`);
    } else {
      const other = usernames.get(person.username);
      if (other !== undefined)
        problems.push(`${at}: shares its username with people, entry ${other}`);
      else usernames.set(person.username, index + 1);
    }
    if (!isText(person.password)) problems.push(`${at}: password must be a non-empty text`);
  }
  return problems;
};

const ownersProblems = (at: string, owners: unknown, people: Record<string, unknown>): string[] => {
  if (!Array.isArray(owners) || owners.length === 0 || !owners.every(isText)) {
    return [`${at}: owners must be a non-empty list of names`];
  }
  const problems: string[] = [];
  if (new Set(owners).size !== owners.length) problems.push(`${at}: owners names a person twice`);
  if (!owners.every((owner) => Object.hasOwn(people, owner))) {
    problems.push(`${at}: owners names a person the configuration does not know`);
  }
  return problems;
};

// A bank's consents: keys, at least one, none twice. A key is never repeated in a message:
// one that is malformed may be anything a person pasted.
const consentsProblems = (consents: unknown): string[] => {
  if (!Array.isArray(consents)) return ["consents must be a list of keys"];
  if (consents.length === 0) return ["consents must name at least one consent"];
  if (!consents.every((item) => typeof item === "string" && ACCOUNT_KEY.test(item))) {
    return ["consents may hold only keys of a-z, 0-9 and -"];
  }
  if (new Set(consents).size !== consents.length) return ["consents names a consent twice"];
  return [];
};

// The consents a bank lists, or none when the bank or its list is not what it should be:
// that is reported on the bank itself.
const listedConsents = (banks: Record<string, unknown>, bank: unknown): unknown[] => {
  if (typeof bank !== "string" || !Object.hasOwn(banks, bank)) return [];
  const entry = banks[bank];
  return isObject(entry) && Array.isArray(entry.consents) ? entry.consents : [];
};

// Returns every problem, each as a sentence a person can act on. Messages name keys and
// fields, never the values of account numbers.
export const validateConfig = (value: unknown): ConfigResult => {
  if (!isObject(value)) return { ok: false, problems: ["the configuration is not a JSON object"] };
  const problems: string[] = [];
  const section = (name: string): Record<string, unknown> => {
    if (isObject(value[name])) return value[name];
    problems.push(`${name} is missing or is not an object`);
    return {};
  };
  const banks = section("banks");
  const accounts = section("accounts");
  const imports = section("imports");
  problems.push(...unknownFields(value, ["banks", "accounts", "people", "imports"], "section"));
  let people: Record<string, unknown> = {};
  if (value.people !== undefined) {
    if (isObject(value.people)) {
      people = value.people;
      problems.push(...peopleProblems(people));
    } else problems.push("people is not an object");
  }

  for (const [index, [key, bank]] of Object.entries(banks).entries()) {
    const at = labelOf("banks", key, index);
    problems.push(...keyProblem(at, key));
    const aspsp = isObject(bank) && isObject(bank.aspsp) ? bank.aspsp : {};
    if (isObject(bank)) {
      problems.push(
        ...[
          ...unknownFields(bank, ["aspsp", "consents", "counterparty_from_description"]),
          ...fallbackProblems(bank.counterparty_from_description),
          ...(bank.consents === undefined ? [] : consentsProblems(bank.consents)),
        ].map((problem) => `${at}: ${problem}`),
      );
    }
    problems.push(
      ...unknownFields(aspsp, ["name", "country"]).map((problem) => `${at}: aspsp: ${problem}`),
    );
    if (!isText(aspsp.name)) problems.push(`${at}: aspsp.name is missing`);
    if (!isText(aspsp.country) || !/^[A-Z]{2}$/.test(aspsp.country)) {
      problems.push(`${at}: aspsp.country must be a two-letter country code`);
    }
  }

  const ibans = new Map<string, string>();
  const importIds = new Map<string, string>();
  for (const [index, [key, account]] of Object.entries(accounts).entries()) {
    const at = labelOf("accounts", key, index);
    problems.push(...keyProblem(at, key));
    if (!isObject(account)) {
      problems.push(`${at}: is not an object`);
      continue;
    }
    problems.push(
      ...unknownFields(account, [
        "bank",
        "iban",
        "import_id",
        "closed",
        "fetch",
        "savings",
        "consent",
        "owners",
      ]).map((problem) => `${at}: ${problem}`),
    );
    if (!isText(account.bank)) problems.push(`${at}: bank is missing`);
    else if (!Object.hasOwn(banks, account.bank)) {
      problems.push(`${at}: its bank is not configured`);
    }
    if (account.consent === undefined) {
      if (isFetched(account)) problems.push(`${at}: a fetched account needs a consent`);
    } else {
      if (typeof account.consent !== "string" || !ACCOUNT_KEY.test(account.consent)) {
        problems.push(`${at}: consent must be a key of a-z, 0-9 and -`);
      } else if (!listedConsents(banks, account.bank).includes(account.consent)) {
        problems.push(`${at}: its consent is not one its bank lists`);
      }
    }
    if (account.owners !== undefined) problems.push(...ownersProblems(at, account.owners, people));
    if (!isText(account.iban) && !isText(account.import_id)) {
      problems.push(`${at}: needs an iban or an import_id`);
    }
    for (const flag of ["closed", "fetch", "savings"] as const) {
      if (account[flag] !== undefined && typeof account[flag] !== "boolean") {
        problems.push(`${at}: ${flag} must be true or false`);
      }
    }
    for (const field of ["iban", "import_id"] as const) {
      if (account[field] !== undefined && !isText(account[field])) {
        problems.push(`${at}: ${field} must be a non-empty text`);
      }
    }
    for (const [field, seen] of [
      ["iban", ibans],
      ["import_id", importIds],
    ] as const) {
      const written = account[field];
      if (!isText(written)) continue;
      // An IBAN is matched whatever its spacing and case, so it is compared that way here:
      // two spellings of one IBAN would otherwise be two accounts for one row.
      const identifier = field === "iban" ? plainIban(written) : written;
      const other = seen.get(identifier);
      if (other !== undefined) problems.push(`${at}: shares its ${field} with ${other}`);
      else seen.set(identifier, at);
    }
  }

  for (const [index, [key, format]] of Object.entries(imports).entries()) {
    const at = labelOf("imports", key, index);
    problems.push(...keyProblem(at, key));
    problems.push(...formatProblems(format).map((problem) => `${at}: ${problem}`));
  }

  return problems.length === 0 ? { ok: true, config: value as Config } : { ok: false, problems };
};
