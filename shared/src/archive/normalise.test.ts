import assert from "node:assert/strict";
import { test } from "node:test";

import {
  aConfig,
  aFormat,
  anApiRaw,
  anApiRecord,
  anImportRaw,
  anImportRecord,
} from "../../testing/factories.ts";
import type { CounterpartyFallback } from "../config/config.ts";
import { normalise, NormaliseError } from "./normalise.ts";
import type { Sources } from "./normalise.ts";

const SOURCES: Sources = aConfig();

test("an API debit is negative, and its counterparty is the creditor", () => {
  assert.deepEqual(normalise(anApiRecord(), SOURCES), {
    account: "bnka-current",
    source: "api",
    id: "20250102-10000001",
    date: "2025-01-02",
    value_date: "2025-01-02",
    amount: -1234,
    currency: "EUR",
    counterparty_name: "Example Shop",
    counterparty_account: "NL00BNKC0000000009",
    description: "Line one\nLine two",
    code: "CARD",
    original_amount: null,
    original_currency: null,
    first_seen: "2025-01-03T03:00:00Z",
    revised: false,
  });
});

test("an API credit is positive, and its counterparty is the debtor", () => {
  const raw = anApiRaw({
    credit_debit_indicator: "CRDT",
    debtor: { name: "Employer" },
    debtor_account: { iban: "NL00BNKD0000000005" },
  });
  const result = normalise(anApiRecord({ raw }), SOURCES);
  assert.equal(result.amount, 1234);
  assert.equal(result.counterparty_name, "Employer");
  assert.equal(result.counterparty_account, "NL00BNKD0000000005");
});

test("an API record with only the guaranteed fields normalises to nulls", () => {
  const raw = {
    transaction_amount: { currency: "EUR", amount: "5.00" },
    credit_debit_indicator: "DBIT",
    status: "BOOK",
  };
  const result = normalise(anApiRecord({ raw }), SOURCES);
  assert.equal(result.amount, -500);
  assert.equal(result.value_date, null);
  assert.equal(result.counterparty_name, null);
  assert.equal(result.counterparty_account, null);
  assert.equal(result.description, "");
  assert.equal(result.code, null);
});

test("explicit nulls are treated like absent fields", () => {
  const raw = anApiRaw({
    creditor: null,
    creditor_account: null,
    remittance_information: null,
    bank_transaction_code: null,
    value_date: null,
  });
  const result = normalise(anApiRecord({ raw }), SOURCES);
  assert.equal(result.counterparty_name, null);
  assert.equal(result.description, "");
});

test("a counterparty account without an IBAN falls back to its other identification", () => {
  const raw = anApiRaw({ creditor_account: { other: { identification: "12345678" } } });
  assert.equal(normalise(anApiRecord({ raw }), SOURCES).counterparty_account, "12345678");
});

test("the code falls back to the bank's description of it", () => {
  const raw = anApiRaw({ bank_transaction_code: { description: "Card payment" } });
  assert.equal(normalise(anApiRecord({ raw }), SOURCES).code, "Card payment");
});

test("a purchase in another currency carries the original amount, signed like the amount", () => {
  const raw = anApiRaw({
    exchange_rate: {
      unit_currency: "EUR",
      exchange_rate: "160.0",
      instructed_amount: { currency: "JPY", amount: "1500" },
    },
  });
  const result = normalise(anApiRecord({ raw }), SOURCES);
  assert.equal(result.original_amount, -1500);
  assert.equal(result.original_currency, "JPY");
});

test("a record with revisions is marked revised", () => {
  const record = anApiRecord({
    revisions: [{ replaced_at: "2025-01-04T03:00:00Z", raw: anApiRaw() }],
  });
  assert.equal(normalise(record, SOURCES).revised, true);
});

test("the date is the record's date, not re-read from raw", () => {
  const record = anApiRecord({ date: "2025-01-05", raw: anApiRaw({ booking_date: "2025-01-02" }) });
  assert.equal(normalise(record, SOURCES).date, "2025-01-05");
});

test("an import row is read through its format", () => {
  assert.deepEqual(normalise(anImportRecord(), SOURCES), {
    account: "bnka-current",
    source: "import",
    id: "000000000000000001",
    date: "2025-01-02",
    value_date: "2025-01-02",
    amount: -1234,
    currency: "EUR",
    counterparty_name: "Example Shop",
    counterparty_account: "NL00BNKC0000000009",
    description: "Line one\nLine two",
    code: "card",
    original_amount: null,
    original_currency: null,
    first_seen: "2025-04-02T19:00:00Z",
    revised: false,
  });
});

test("an import row with empty optional cells gives nulls", () => {
  const raw = anImportRaw({
    Counterparty: "",
    "Counterparty account": "",
    Type: "",
    "Value date": "",
    "Text 1": "",
    "Text 2": "",
  });
  const result = normalise(anImportRecord({ raw }), SOURCES);
  assert.equal(result.counterparty_name, null);
  assert.equal(result.counterparty_account, null);
  assert.equal(result.code, null);
  assert.equal(result.value_date, null);
  assert.equal(result.description, "");
});

test("an import row's text cells are trimmed, and a blank one is absent", () => {
  const raw = anImportRaw({
    Counterparty: "  Example Shop ",
    "Counterparty account": " ",
    Type: "\tcard",
    "Text 1": " ",
    "Text 2": " Line two  ",
    "Text 3": "",
  });
  const result = normalise(anImportRecord({ raw }), SOURCES);
  assert.equal(result.counterparty_name, "Example Shop");
  assert.equal(result.counterparty_account, null);
  assert.equal(result.code, "card");
  assert.equal(result.description, "Line two");
});

test("trimming is for text: a padded amount or date is still an error", () => {
  for (const raw of [
    anImportRaw({ Amount: " -12,34" }),
    anImportRaw({ "Value date": "2025-01-02 " }),
  ]) {
    assert.throws(() => normalise(anImportRecord({ raw }), SOURCES), NormaliseError);
  }
});

test("a format without optional columns gives nulls for them", () => {
  const formats = aConfig({
    imports: {
      "example-export": aFormat({
        value_date: undefined,
        counterparty_name: undefined,
        counterparty_account: undefined,
        description: undefined,
        code: undefined,
        original_amount: undefined,
        original_currency: undefined,
      }),
    },
  });
  const result = normalise(anImportRecord(), formats);
  assert.equal(result.counterparty_name, null);
  assert.equal(result.description, "");
  assert.equal(result.original_amount, null);
});

test("an imported foreign purchase carries the original amount, signed like the amount", () => {
  const raw = anImportRaw({ "Original amount": "74,50", "Original currency": "DKK" });
  const result = normalise(anImportRecord({ raw }), SOURCES);
  assert.equal(result.original_amount, -7450);
  assert.equal(result.original_currency, "DKK");
});

test("an imported original amount written with a bare decimal mark is a whole amount", () => {
  const raw = anImportRaw({ "Original amount": "25,", "Original currency": "GBP" });
  const result = normalise(anImportRecord({ raw }), SOURCES);
  assert.equal(result.original_amount, -2500);
  assert.equal(result.original_currency, "GBP");
});

test("an import format's thousands separator is read in the amount and the original amount", () => {
  const formats = aConfig({
    imports: {
      "example-export": aFormat({
        amount: { column: "Amount", decimal: ",", thousands: "." },
        original_amount: { column: "Original amount", decimal: ",", thousands: "." },
      }),
    },
  });
  const raw = anImportRaw({
    Amount: "-1.786,00",
    "Original amount": "18.540,",
    "Original currency": "SEK",
  });
  const result = normalise(anImportRecord({ raw }), formats);
  assert.equal(result.amount, -178600);
  assert.equal(result.original_amount, -1854000);
});

test("without a thousands separator in the format, a grouped amount is still an error", () => {
  const raw = anImportRaw({ Amount: "-1.786,00" });
  assert.throws(() => normalise(anImportRecord({ raw }), SOURCES), /amount that cannot be read/);
});

// A format whose amount is unsigned, its direction in a column of its own, and whose
// currency is the same on every row.
const SIGNED: Sources = aConfig({
  imports: {
    "example-export": aFormat({
      currency: { value: "EUR" },
      sign: { column: "Direction", negative: "Debit", positive: "Credit" },
    }),
  },
});
const signedRaw = (overrides: Record<string, string> = {}) =>
  anImportRaw({ Amount: "12,34", Currency: "", Direction: "Debit", ...overrides });

test("a sign column makes a debit negative and a credit positive", () => {
  const debit = normalise(anImportRecord({ raw: signedRaw() }), SIGNED);
  assert.equal(debit.amount, -1234);
  assert.equal(debit.currency, "EUR");
  const credit = normalise(anImportRecord({ raw: signedRaw({ Direction: "Credit" }) }), SIGNED);
  assert.equal(credit.amount, 1234);
});

test("a zero amount marked negative is zero, not negative zero", () => {
  const result = normalise(anImportRecord({ raw: signedRaw({ Amount: "0,00" }) }), SIGNED);
  assert.ok(Object.is(result.amount, 0));
});

test("under a sign column, the original amount takes the amount's sign", () => {
  const raw = signedRaw({ "Original amount": "10,00", "Original currency": "USD" });
  const result = normalise(anImportRecord({ raw }), SIGNED);
  assert.equal(result.original_amount, -1000);
  assert.equal(result.original_currency, "USD");
});

test("under a sign column, a zero amount does not lose the original amount's sign", () => {
  const raw = signedRaw({ Amount: "0,00", "Original amount": "10,00", "Original currency": "USD" });
  const result = normalise(anImportRecord({ raw }), SIGNED);
  assert.ok(Object.is(result.amount, 0));
  assert.equal(result.original_amount, -1000);
});

test("a fixed currency is used whatever the currency cell holds", () => {
  const sources = aConfig({
    imports: { "example-export": aFormat({ currency: { value: "DKK" } }) },
  });
  const result = normalise(anImportRecord({ raw: anImportRaw({ Currency: "x" }) }), sources);
  assert.equal(result.amount, -1234);
  assert.equal(result.currency, "DKK");
});

const unreadable: [string, () => unknown, RegExp][] = [
  [
    "an import row with a signed amount under a sign column",
    () => normalise(anImportRecord({ raw: signedRaw({ Amount: "-12,34" }) }), SIGNED),
    /has an amount that cannot be read$/,
  ],
  [
    "an import row with a plus-signed amount under a sign column",
    () => normalise(anImportRecord({ raw: signedRaw({ Amount: "+12,34" }) }), SIGNED),
    /has an amount that cannot be read$/,
  ],
  [
    "an import row with a signed original amount under a sign column",
    () =>
      normalise(
        anImportRecord({
          raw: signedRaw({ "Original amount": "-10,00", "Original currency": "USD" }),
        }),
        SIGNED,
      ),
    /has an original amount that cannot be read$/,
  ],
  ...["Debit ", "debit", "", "Other"].map((direction): [string, () => unknown, RegExp] => [
    `an import row whose sign cell is ${JSON.stringify(direction)}`,
    () => normalise(anImportRecord({ raw: signedRaw({ Direction: direction }) }), SIGNED),
    /has a sign that cannot be read$/,
  ]),
  [
    "an API record without a currency",
    () =>
      normalise(
        anApiRecord({ raw: anApiRaw({ transaction_amount: { amount: "1.00" } }) }),
        SOURCES,
      ),
    /currency/,
  ],
  [
    "an API record with an unreadable amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({ transaction_amount: { currency: "EUR", amount: "1.234,56" } }),
        }),
        SOURCES,
      ),
    /amount/,
  ],
  [
    "an API record with a signed amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({ transaction_amount: { currency: "EUR", amount: "-1.00" } }),
        }),
        SOURCES,
      ),
    /amount/,
  ],
  [
    "an API record without a direction",
    () => normalise(anApiRecord({ raw: anApiRaw({ credit_debit_indicator: undefined }) }), SOURCES),
    /direction/,
  ],
  [
    "an import record of an unknown format",
    () => normalise(anImportRecord({ format: "gone" }), SOURCES),
    /format gone is not configured/,
  ],
  [
    "an import row with an unreadable amount",
    () => normalise(anImportRecord({ raw: anImportRaw({ Amount: "1.234,56" }) }), SOURCES),
    /amount/,
  ],
  [
    "an import row without a currency",
    () => normalise(anImportRecord({ raw: anImportRaw({ Currency: "" }) }), SOURCES),
    /currency/,
  ],
  [
    "an import row with an unreadable value date",
    () => normalise(anImportRecord({ raw: anImportRaw({ "Value date": "02-01-2025" }) }), SOURCES),
    /value date/,
  ],
  [
    "an API record with an unreadable instructed amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({
            exchange_rate: { instructed_amount: { currency: "JPY", amount: "1.500,00" } },
          }),
        }),
        SOURCES,
      ),
    /original amount/,
  ],
  [
    "an API record with an instructed amount that is a number",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({
            exchange_rate: { instructed_amount: { currency: "JPY", amount: 1500 } },
          }),
        }),
        SOURCES,
      ),
    /original amount/,
  ],
  [
    "an API record with a signed instructed amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({
            exchange_rate: { instructed_amount: { currency: "JPY", amount: "-15" } },
          }),
        }),
        SOURCES,
      ),
    /original amount/,
  ],
  [
    "an API record with a lowercase currency",
    () =>
      normalise(
        anApiRecord({ raw: anApiRaw({ transaction_amount: { currency: "eur", amount: "1.00" } }) }),
        SOURCES,
      ),
    /currency/,
  ],
  [
    "an import row with a padded currency",
    () => normalise(anImportRecord({ raw: anImportRaw({ Currency: " EUR" }) }), SOURCES),
    /currency/,
  ],
  [
    "an API record with a lowercase instructed currency",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({
            exchange_rate: { instructed_amount: { currency: "jpy", amount: "1500" } },
          }),
        }),
        SOURCES,
      ),
    /original currency/,
  ],
  [
    "an import row with a lowercase original currency",
    () =>
      normalise(
        anImportRecord({
          raw: anImportRaw({ "Original amount": "74,50", "Original currency": "dkk" }),
        }),
        SOURCES,
      ),
    /original currency/,
  ],
  [
    "an API record with an unreadable value date",
    () => normalise(anApiRecord({ raw: anApiRaw({ value_date: "02-01-2025" }) }), SOURCES),
    /value date/,
  ],
  [
    "an API record with a plus sign on the amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({ transaction_amount: { currency: "EUR", amount: "+5.00" } }),
        }),
        SOURCES,
      ),
    /amount/,
  ],
  [
    "an API record with a negative zero amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({ transaction_amount: { currency: "EUR", amount: "-0.00" } }),
        }),
        SOURCES,
      ),
    /amount/,
  ],
  [
    "an API record with an instructed amount but no currency",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({ exchange_rate: { instructed_amount: { amount: "1500" } } }),
        }),
        SOURCES,
      ),
    /has an original amount without a currency$/,
  ],
  [
    "an API record with an instructed currency but no amount",
    () =>
      normalise(
        anApiRecord({
          raw: anApiRaw({ exchange_rate: { instructed_amount: { currency: "JPY" } } }),
        }),
        SOURCES,
      ),
    /has an original currency without an amount$/,
  ],
  [
    "an import row with an original amount but no currency",
    () => normalise(anImportRecord({ raw: anImportRaw({ "Original amount": "74,50" }) }), SOURCES),
    /has an original amount without a currency$/,
  ],
  [
    "an import row with an original currency but no amount",
    () => normalise(anImportRecord({ raw: anImportRaw({ "Original currency": "DKK" }) }), SOURCES),
    /has an original currency without an amount$/,
  ],
];

for (const [name, act, message] of unreadable) {
  test(`${name} is an error that names the record and nothing private`, () => {
    assert.throws(act, (error: unknown) => {
      assert.ok(error instanceof NormaliseError);
      assert.match(error.message, message);
      assert.match(error.message, /^bnka-current\/(api|import)\//);
      assert.ok(!/Example Shop|NL00|12[.,]34|1\.234/.test(error.message), error.message);
      return true;
    });
  });
}

test("a description column named like an inherited property reads as empty", () => {
  const formats = aConfig({
    imports: {
      "example-export": aFormat({ description: { columns: ["Text 1", "constructor", "Text 2"] } }),
    },
  });
  const result = normalise(anImportRecord(), formats);
  assert.ok(!result.description.includes("function"));
  assert.equal(result.description, normalise(anImportRecord(), SOURCES).description);
});

test("a normalise error carries its class name", () => {
  assert.equal(new NormaliseError("x").name, "NormaliseError");
});

// A missing counterparty, read from the description when the source asks.

const optedIn = (fallback: CounterpartyFallback = true): Sources =>
  aConfig({
    banks: {
      bnka: {
        aspsp: { name: "Example Bank", country: "NL" },
        counterparty_from_description: fallback,
      },
    },
    imports: { "example-export": aFormat({ counterparty_from_description: fallback }) },
  });

const nameless = (overrides: Record<string, unknown> = {}) =>
  anApiRecord({
    raw: anApiRaw({
      creditor: null,
      creditor_account: null,
      remittance_information: ["Shop   >CITY 1.2.2026 rest", "Second line"],
      ...overrides,
    }),
  });

test("an API record without a creditor takes the shop from the description when its bank asks", () => {
  const result = normalise(nameless(), optedIn());
  assert.equal(result.counterparty_name, "Shop");
  assert.equal(result.counterparty_account, null);
  assert.equal(result.description, "Shop   >CITY 1.2.2026 rest\nSecond line");
});

test("the source's own counterparty comes first, even when the description would match", () => {
  const result = normalise(nameless({ creditor: { name: "Real Name" } }), optedIn());
  assert.equal(result.counterparty_name, "Real Name");
});

test("a creditor name of whitespace alone is replaced only when the bank asks", () => {
  const record = nameless({ creditor: { name: "   " } });
  assert.equal(normalise(record, optedIn()).counterparty_name, "Shop");
  assert.equal(normalise(record, SOURCES).counterparty_name, "   ");
});

test("a bank that does not ask keeps a nameless record nameless", () => {
  assert.equal(normalise(nameless(), SOURCES).counterparty_name, null);
});

test("an API record of an account the configuration does not know gets no fallback", () => {
  const record = { ...nameless(), account: "bnkz-unknown" };
  assert.equal(normalise(record, optedIn()).counterparty_name, null);
});

test("money in without a debtor reads the description the same way", () => {
  const record = nameless({ credit_debit_indicator: "CRDT", debtor: null, debtor_account: null });
  assert.equal(normalise(record, optedIn()).counterparty_name, "Shop");
});

test("an import format that asks reads its description when the row has no counterparty", () => {
  const raw = anImportRaw({ Counterparty: "", "Text 1": "SHOP NAME        CITY    NLD" });
  const withoutColumn = aConfig({
    imports: {
      "example-export": aFormat({
        counterparty_name: undefined,
        counterparty_from_description: true,
      }),
    },
  });
  assert.equal(normalise(anImportRecord({ raw }), withoutColumn).counterparty_name, "SHOP NAME");
  assert.equal(normalise(anImportRecord({ raw }), optedIn()).counterparty_name, "SHOP NAME");
});

test("an import row's own counterparty comes first", () => {
  const raw = anImportRaw({ "Text 1": "SHOP NAME        CITY    NLD" });
  assert.equal(normalise(anImportRecord({ raw }), optedIn()).counterparty_name, "Example Shop");
});

test("the first line is the first with text in it, as the view builds the description", () => {
  const raw = anImportRaw({ Counterparty: "", "Text 1": " ", "Text 2": "SHOP   CITY" });
  assert.equal(normalise(anImportRecord({ raw }), optedIn()).counterparty_name, "SHOP");
});

test("a pattern of the source's own is used in place of the default", () => {
  const record = nameless({ remittance_information: ["Shop >CITY"] });
  assert.equal(normalise(record, optedIn({ pattern: "^(\\S+) >" })).counterparty_name, "Shop");
});
