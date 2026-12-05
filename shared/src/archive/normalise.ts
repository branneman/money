import type { Config, CounterpartyFallback, ImportFormat, SignColumn } from "../config/config.ts";
import { fromDescription } from "./counterparty.ts";
import { CURRENCY_CODE, parseAmount } from "../util/amounts.ts";
import { isIsoDate, parseDate } from "../util/dates.ts";
import { isObject, isText } from "../util/guards.ts";
import { identityOf } from "./record.ts";
import type { ApiRecord, ArchiveRecord, ImportRecord, Source } from "./record.ts";

// What every reader works on. `raw` is never interpreted anywhere but in this file.
export type Transaction = {
  account: string;
  source: Source;
  id: string;
  date: string;
  value_date: string | null;
  amount: number;
  currency: string;
  counterparty_name: string | null;
  counterparty_account: string | null;
  description: string;
  code: string | null;
  original_amount: number | null;
  original_currency: string | null;
  first_seen: string;
  revised: boolean;
};

export class NormaliseError extends Error {
  override name = "NormaliseError";
}

// Messages name the record and the field. They never repeat a value from `raw`.
const failure = (record: ArchiveRecord, problem: string): NormaliseError =>
  new NormaliseError(`${identityOf(record)} ${problem}`);

const text = (value: unknown): string | null => (isText(value) ? value : null);

const object = (value: unknown): Record<string, unknown> => (isObject(value) ? value : {});

// The API's amounts carry no sign: the direction is a separate field.
const unsignedAmount = (value: unknown, currency: string): number | null => {
  const amount = text(value);
  return amount === null || /^[+-]/.test(amount) ? null : parseAmount(amount, ".", currency);
};

// An original amount and an original currency come together or not at all.
const checkPaired = (record: ArchiveRecord, hasAmount: boolean, hasCurrency: boolean): void => {
  if (hasAmount && !hasCurrency) throw failure(record, "has an original amount without a currency");
  if (hasCurrency && !hasAmount)
    throw failure(record, "has an original currency without an amount");
};

const withSign = (magnitude: number, like: number): number =>
  like < 0 && magnitude !== 0 ? -Math.abs(magnitude) : Math.abs(magnitude);

// The source's own counterparty, unless it has none and the source asks for the one in its
// description. A name of whitespace alone counts as none only then, so a source that does
// not ask is read exactly as before.
const named = (
  own: string | null,
  fallback: CounterpartyFallback | undefined,
  description: string,
): string | null => {
  if (fallback === undefined || (own !== null && own.trim() !== "")) return own;
  return fromDescription(fallback, description);
};

const common = (record: ArchiveRecord) => ({
  account: record.account,
  source: record.source,
  id: record.id,
  date: record.date,
});

const normaliseApi = (
  record: ApiRecord,
  fallback: CounterpartyFallback | undefined,
): Transaction => {
  const { raw } = record;
  const money = object(raw.transaction_amount);
  const currency = text(money.currency);
  if (currency === null) throw failure(record, "has no currency");
  if (!CURRENCY_CODE.test(currency)) throw failure(record, "has a currency that cannot be read");
  const magnitude = unsignedAmount(money.amount, currency);
  if (magnitude === null) throw failure(record, "has an amount that cannot be read");
  const indicator = raw.credit_debit_indicator;
  if (indicator !== "CRDT" && indicator !== "DBIT") throw failure(record, "has no direction");
  const amount = withSign(magnitude, indicator === "DBIT" ? -1 : 1);

  const party = object(indicator === "DBIT" ? raw.creditor : raw.debtor);
  const partyAccount = object(indicator === "DBIT" ? raw.creditor_account : raw.debtor_account);
  const code = object(raw.bank_transaction_code);
  const instructed = object(object(raw.exchange_rate).instructed_amount);
  const originalCurrency = text(instructed.currency);
  // An amount of the wrong type is present, and is then an amount that cannot be read.
  const hasOriginal =
    instructed.amount !== undefined && instructed.amount !== null && instructed.amount !== "";
  checkPaired(record, hasOriginal, originalCurrency !== null);
  if (originalCurrency !== null && !CURRENCY_CODE.test(originalCurrency)) {
    throw failure(record, "has an original currency that cannot be read");
  }
  const original =
    originalCurrency === null ? null : unsignedAmount(instructed.amount, originalCurrency);
  if (originalCurrency !== null && original === null) {
    throw failure(record, "has an original amount that cannot be read");
  }
  const valueDate = text(raw.value_date);
  if (valueDate !== null && !isIsoDate(valueDate)) {
    throw failure(record, "has a value date that cannot be read");
  }
  const lines = Array.isArray(raw.remittance_information)
    ? (raw.remittance_information as unknown[]).filter((line) => text(line) !== null)
    : [];
  const description = lines.join("\n");

  return {
    ...common(record),
    value_date: valueDate,
    amount,
    currency,
    counterparty_name: named(text(party.name), fallback, description),
    counterparty_account:
      text(partyAccount.iban) ?? text(object(partyAccount.other).identification),
    description,
    code: text(code.code) ?? text(code.description),
    original_amount: original === null ? null : withSign(original, amount),
    original_currency: original === null ? null : originalCurrency,
    first_seen: record.first_seen,
    revised: record.revisions.length > 0,
  };
};

const normaliseImport = (record: ImportRecord, format: ImportFormat): Transaction => {
  const cell = (column: { column: string } | undefined): string | null =>
    column === undefined ? null : text(record.raw[column.column]);
  // A text cell as the view shows it: without the padding some banks add, and absent when
  // nothing is left. `raw` keeps the cell as it was.
  const shown = (value: string | null): string | null => {
    const trimmed = value?.trim() ?? "";
    return trimmed === "" ? null : trimmed;
  };

  // With a sign column, the direction is that column's, so an amount with a sign of its own
  // could contradict it and is refused.
  const unsigned = (value: string | null): string | null =>
    format.sign !== undefined && value !== null && /^[+-]/.test(value) ? null : value;

  const currency = "value" in format.currency ? format.currency.value : cell(format.currency);
  if (currency === null) throw failure(record, "has no currency");
  if (!CURRENCY_CODE.test(currency)) throw failure(record, "has a currency that cannot be read");
  const parsed = parseAmount(
    unsigned(cell(format.amount)) ?? "",
    format.amount.decimal,
    currency,
    format.amount.thousands,
  );
  if (parsed === null) throw failure(record, "has an amount that cannot be read");
  // The sign cell is matched exactly: a padded or differently cased one is not read.
  const direction = (sign: SignColumn): -1 | 1 => {
    const value = cell(sign);
    if (value === sign.negative) return -1;
    if (value === sign.positive) return 1;
    throw failure(record, "has a sign that cannot be read");
  };
  // The sign the original amount takes: the sign column's own, so a zero amount does not
  // lose it, or else the amount's.
  const sign = format.sign === undefined ? parsed : direction(format.sign);
  const amount = withSign(parsed, sign);

  const valueDateText = cell(format.value_date);
  const valueDate =
    valueDateText === null || format.value_date === undefined
      ? null
      : parseDate(valueDateText, format.value_date.format);
  if (valueDateText !== null && valueDate === null) {
    throw failure(record, "has a value date that cannot be read");
  }

  const originalCurrency = cell(format.original_currency);
  const originalText = cell(format.original_amount);
  checkPaired(record, originalText !== null, originalCurrency !== null);
  if (originalCurrency !== null && !CURRENCY_CODE.test(originalCurrency)) {
    throw failure(record, "has an original currency that cannot be read");
  }
  const original =
    originalCurrency === null || originalText === null || format.original_amount === undefined
      ? null
      : parseAmount(
          unsigned(originalText) ?? "",
          format.original_amount.decimal,
          originalCurrency,
          format.original_amount.thousands,
        );
  if (originalCurrency !== null && originalText !== null && original === null) {
    throw failure(record, "has an original amount that cannot be read");
  }

  const description = (format.description?.columns ?? [])
    .map((column) => shown(text(Object.hasOwn(record.raw, column) ? record.raw[column] : null)))
    .filter((line) => line !== null)
    .join("\n");

  return {
    ...common(record),
    value_date: valueDate,
    amount,
    currency,
    counterparty_name: named(
      shown(cell(format.counterparty_name)),
      format.counterparty_from_description,
      description,
    ),
    counterparty_account: shown(cell(format.counterparty_account)),
    description,
    code: shown(cell(format.code)),
    original_amount: original === null ? null : withSign(original, sign),
    original_currency: original === null ? null : originalCurrency,
    first_seen: record.first_seen,
    revised: record.revisions.length > 0,
  };
};

// What the view reads from the configuration: an import format for an imported record,
// and for a fetched one the bank its account is at.
export type Sources = Readonly<Pick<Config, "banks" | "accounts" | "imports">>;

// The fallback of the bank an API record's account is at. An account or bank the
// configuration does not hold has none.
const bankFallback = (
  record: ApiRecord,
  { banks, accounts }: Sources,
): CounterpartyFallback | undefined => {
  if (!Object.hasOwn(accounts, record.account)) return undefined;
  const bank = accounts[record.account].bank;
  return Object.hasOwn(banks, bank) ? banks[bank].counterparty_from_description : undefined;
};

export const normalise = (record: ArchiveRecord, sources: Sources): Transaction => {
  if (record.source === "api") return normaliseApi(record, bankFallback(record, sources));
  const formats = sources.imports;
  if (!Object.hasOwn(formats, record.format)) {
    throw failure(
      record,
      `is of import format ${record.format}, but format ${record.format} is not configured`,
    );
  }
  return normaliseImport(record, formats[record.format]);
};
