import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { apiStarts, identityOf, validateConfig, view, visibleRecords } from "@money/shared";
import type { ArchiveRecord } from "@money/shared";
import { readArchive } from "@money/shared/node";

import { KNOWN_CARD_TEXTS, KNOWN_COUNTERPARTIES } from "./counterparties.ts";
import { iso, monthsFrom, parts, twelveMonthsBefore, utcDay } from "./dates.ts";
import {
  ARCHIVE_DIR,
  buildArchive,
  CONFIG_PATH,
  OUTAGES,
  renderArchive,
  renderConfig,
} from "./generate.ts";
import { CLIENTS, TOM_BARS, TOM_BUFFER } from "./freelance.ts";
import {
  BARS,
  EMPLOYERS,
  END,
  LOCKDOWNS,
  MILA_BUFFER,
  MORNING_AFTER,
  RESTAURANTS,
  simulate,
} from "./household.ts";
import type { Posting } from "./household.ts";
import { parseHash, verifyPassword } from "../server/src/auth/password.ts";
import { serverConfigProblems } from "../server/src/people.ts";
import { ACCOUNTS, CONFIG, importedAt, PEOPLE, SWITCH } from "./world.ts";
import type { AccountInfo, AccountKey } from "./world.ts";

const records = buildArchive();
const files = renderArchive(records);
const shown = view(records, CONFIG);
const of = (account: AccountKey, source: "api" | "import"): ArchiveRecord[] =>
  records.filter((record) => record.account === account && record.source === source);

test("the committed archive is exactly what the generator produces", async () => {
  const onDisk = renderArchive(await readArchive(ARCHIVE_DIR));
  assert.deepEqual([...onDisk.keys()].toSorted(), [...files.keys()].toSorted());
  for (const [path, text] of files) {
    // Compared by equality, not deepEqual on the text: a mismatch would print megabytes.
    assert.ok(
      readFileSync(`${ARCHIVE_DIR}/${path}`, "utf8") === text,
      `${path} is stale: run npm run fixtures`,
    );
  }
  assert.ok(
    readFileSync(CONFIG_PATH, "utf8") === renderConfig(),
    "config.json is stale: run npm run fixtures",
  );
});

test("generating twice gives the same bytes", () => {
  assert.deepEqual([...renderArchive(buildArchive())], [...files]);
});

test("the configuration is valid", () => {
  const result = validateConfig(JSON.parse(renderConfig()));
  assert.deepEqual(result.ok ? [] : result.problems, []);
});

test("identity is unique across the whole archive", () => {
  const identities = records.map(identityOf);
  assert.equal(new Set(identities).size, identities.length);
});

// An account no route reaches, as the new joint savings, has no records of its own.
const reached = (account: AccountInfo): boolean =>
  account.reach.api !== undefined || account.reach.import !== undefined;

test("every configured account a route reaches has records, and only from the sources that reach it", () => {
  for (const [key, account] of Object.entries(ACCOUNTS) as [
    AccountKey,
    (typeof ACCOUNTS)[AccountKey],
  ][]) {
    assert.equal(of(key, "api").length > 0, account.reach.api !== undefined, `${key} api`);
    assert.equal(of(key, "import").length > 0, account.reach.import !== undefined, `${key} import`);
  }
  assert.deepEqual(
    [...new Set(records.map((record) => record.account))].toSorted(),
    Object.keys(CONFIG.accounts)
      .filter((key) => reached(ACCOUNTS[key as AccountKey]))
      .toSorted(),
  );
  assert.deepEqual(
    (Object.keys(ACCOUNTS) as AccountKey[]).filter((key) => !reached(ACCOUNTS[key])),
    ["bnkb-joint-savings"],
  );
});

// A sync against this configuration asks the API for exactly the open accounts it reaches:
// one with an IBAN that only exports reach says so with fetch false.
test("the configuration leaves every account the API does not reach unfetched", () => {
  for (const [key, account] of Object.entries(ACCOUNTS) as [AccountKey, AccountInfo][]) {
    const configured = CONFIG.accounts[key];
    const fetched =
      configured.iban !== undefined && configured.closed !== true && configured.fetch !== false;
    assert.equal(fetched, account.reach.api !== undefined && account.closed !== true, key);
    assert.equal(
      configured.fetch,
      account.iban !== undefined && !account.reach.api ? false : undefined,
      key,
    );
  }
});

test("accounts without an IBAN are recognised by their import id", () => {
  for (const key of ["bnka-card", "bnkb-card"] as const) {
    assert.equal(CONFIG.accounts[key].iban, undefined);
    assert.ok(
      of(key, "import").every((record) => record.raw.Card === CONFIG.accounts[key].import_id),
    );
  }
});

test("where both sources cover an account, they overlap and the view hides the import", () => {
  const starts = apiStarts(records);
  for (const key of ["bnka-personal", "bnka-joint"] as const) {
    const start = starts.get(key) ?? "";
    // The API reaches back to 1 January 2025; the first booking is on or just after it.
    assert.ok(start >= "2025-01-01" && start <= "2025-01-03", `${key} starts at ${start}`);
    const overlapping = of(key, "import").filter((record) => record.date >= start);
    assert.ok(
      overlapping.length > 50,
      `${key} has only ${overlapping.length} overlapping import records`,
    );
    assert.ok(of(key, "import").some((record) => record.date < start));
    const visible = new Set(visibleRecords(records).map(identityOf));
    assert.ok(overlapping.every((record) => !visible.has(identityOf(record))));
  }
  assert.ok(shown.length < records.length);
});

test("the closed account receives nothing after it closed", () => {
  assert.equal(CONFIG.accounts["bnka-joint"].closed, true);
  const last = of("bnka-joint", "api").at(-1)?.date ?? "";
  assert.equal(last, "2026-04-01");
});

const dayOf = (date: string): number => {
  const [y, m, d] = date.split("-").map(Number);
  return utcDay(y, m, d);
};
const accountByIban = new Map(
  Object.entries(ACCOUNTS).flatMap(([key, account]) =>
    account.iban === undefined ? [] : [[account.iban, key as AccountKey] as const],
  ),
);

test("every transfer between the household's own accounts appears on both", () => {
  let pairs = 0;
  let switchMove = false;
  for (const item of shown) {
    const other =
      item.counterparty_account === null ? undefined : accountByIban.get(item.counterparty_account);
    if (other === undefined) continue;
    // An import-only account has nothing for a quarter that has not been exported yet.
    if (
      ACCOUNTS[other].reach.api === undefined &&
      importedAt(other, dayOf(item.date), END + 1) === null
    ) {
      continue;
    }
    const match = shown.find(
      (candidate) =>
        candidate.account === other &&
        candidate.date === item.date &&
        candidate.amount === -item.amount &&
        candidate.description === item.description,
    );
    assert.ok(match, `${item.account}/${item.id} has no counterpart on ${other}`);
    pairs++;
    if (
      item.account === "bnka-joint" &&
      other === "bnkb-joint" &&
      item.description === "Saldo overboeken"
    ) {
      switchMove = true;
    }
  }
  assert.ok(pairs > 300, `only ${pairs} paired transfers`);
  assert.ok(switchMove, "the switch-day move from bnka-joint to bnkb-joint");
});

test("every account that changes at the switch does so on the switch day", () => {
  const switchDate = iso(SWITCH);
  for (const key of ["bnka-joint", "bnka-joint-savings", "bnka-card"] as const) {
    assert.equal(CONFIG.accounts[key].closed, true, `${key} is closed`);
    const mine = records.filter((record) => record.account === key);
    assert.ok(mine.length > 0);
    assert.ok(
      mine.every((record) => record.date <= switchDate),
      `${key} has records after the switch`,
    );
  }
  for (const key of (Object.keys(ACCOUNTS) as AccountKey[]).filter(
    (name) => name.startsWith("bnkb-") && reached(ACCOUNTS[name]),
  )) {
    const mine = records.filter((record) => record.account === key);
    assert.ok(mine.length > 0, key);
    assert.ok(
      mine.every((record) => record.date >= switchDate),
      `${key} has records before the switch`,
    );
  }
});

test("nothing is first seen during an outage, and the next night catches up", () => {
  const api = of("bnka-personal", "api");
  for (const [from, to] of OUTAGES) {
    const inside = api.filter((record) => {
      const seen = record.first_seen.slice(0, 10);
      return seen >= iso(from) && seen <= iso(to);
    });
    assert.equal(inside.length, 0, `first seen during the outage from ${iso(from)}`);
    const caughtUp = api.filter(
      (record) =>
        record.date >= iso(from) &&
        record.date <= iso(to) &&
        record.first_seen.startsWith(iso(to + 1)),
    );
    assert.ok(caughtUp.length > 0, `nothing caught up on ${iso(to + 1)}`);
  }
});

test("API records are internally consistent", () => {
  const api = records.filter((record) => record.source === "api");
  let lateBooked = 0;
  for (const record of api) {
    const raw = record.raw;
    assert.ok(String(raw.transaction_date) <= String(raw.booking_date), identityOf(record));
    if (String(raw.transaction_date) < String(raw.booking_date)) lateBooked++;
    const iban = ACCOUNTS[record.account as AccountKey].iban;
    const side = raw.credit_debit_indicator === "CRDT" ? raw.creditor_account : raw.debtor_account;
    assert.deepEqual(side, { iban }, identityOf(record));
    for (const revision of record.revisions) {
      assert.notDeepEqual(revision.raw, record.raw, identityOf(record));
    }
  }
  assert.ok(lateBooked > 100, `only ${lateBooked} booked after their transaction date`);
});

test("interest is only paid on an account that already has transactions", () => {
  let interest = 0;
  for (const key of Object.keys(ACCOUNTS) as AccountKey[]) {
    const mine = shown.filter((item) => item.account === key);
    const first = mine.find((item) => item.description.startsWith("Rente") === false);
    for (const item of mine.filter((candidate) => candidate.description.startsWith("Rente"))) {
      interest++;
      assert.ok(first !== undefined && first.date <= item.date, `${key} interest before activity`);
      assert.ok(item.amount > 0);
    }
  }
  assert.ok(interest > 0);
});

// Holds a set of names to a committed list, both ways: nothing outside the list, and no
// exact entry of the list that nothing uses.
const heldTo = (found: ReadonlySet<string>, known: readonly (string | RegExp)[], what: string) => {
  const matches = (name: string, entry: string | RegExp): boolean =>
    typeof entry === "string" ? entry === name : entry.test(name);
  for (const name of found) {
    assert.ok(
      known.some((entry) => matches(name, entry)),
      `${what} "${name}" is not in fixtures/counterparties.ts`,
    );
  }
  for (const entry of known) {
    if (typeof entry !== "string") continue;
    assert.ok(found.has(entry), `${what} "${entry}" is listed but never generated`);
  }
};

test("every counterparty is one the committed list knows, and the list has no dead entry", () => {
  const names = new Set(
    shown.flatMap((item) => (item.counterparty_name === null ? [] : [item.counterparty_name])),
  );
  assert.ok(names.size > 100, `only ${names.size} distinct counterparties`);
  heldTo(names, KNOWN_COUNTERPARTIES, "counterparty");
});

test("every card row's first line of text is one the committed list knows", () => {
  const cardRows = shown.filter(
    (item) => ACCOUNTS[item.account as AccountKey].format === "card-export",
  );
  assert.ok(cardRows.length > 100, `only ${cardRows.length} card rows`);
  // The format has no counterparty column, so a row's counterparty is the merchant its padded
  // text starts with; the settlement, which is not padded, has none.
  for (const item of cardRows) {
    const merchant = /^(.+?) {2,}/.exec(item.description)?.[1] ?? null;
    assert.equal(item.counterparty_name, merchant, item.description);
  }
  assert.ok(cardRows.some((item) => item.counterparty_name === null));
  assert.ok(cardRows.some((item) => item.counterparty_name !== null));
  const texts = new Set(cardRows.map((item) => item.description.split("\n")[0]));
  heldTo(texts, KNOWN_CARD_TEXTS, "card text");
});

test("every record normalises, and amounts are never zero", () => {
  assert.ok(shown.every((item) => Number.isSafeInteger(item.amount) && item.amount !== 0));
  assert.ok(shown.every((item) => item.currency === "EUR"));
});

test("no generated IBAN can be a real one", () => {
  const ibans = shown.flatMap((item) =>
    item.counterparty_account === null ? [] : [item.counterparty_account],
  );
  assert.ok(ibans.length > 1000);
  // Check digits 00 never pass the IBAN checksum.
  for (const iban of ibans) assert.match(iban, /^NL00[A-Z]{4}\d{10}$/);
  for (const account of Object.values(CONFIG.accounts)) {
    if (account.iban !== undefined) assert.match(account.iban, /^NL00BNK[AB]\d{10}$/);
  }
});

test("records were seen after they were booked, and revisions after that", () => {
  for (const record of records) {
    assert.ok(record.first_seen.slice(0, 10) > record.date, identityOf(record));
    for (const revision of record.revisions) assert.ok(revision.replaced_at > record.first_seen);
  }
});

test("the archive contains the cases the app has to handle", () => {
  const count = (predicate: (item: (typeof shown)[number]) => boolean): number =>
    shown.filter(predicate).length;
  assert.ok(records.length > 5000, `only ${records.length} records`);
  assert.ok(count((item) => item.revised) > 5, "revised transactions");
  assert.ok(count((item) => item.original_currency !== null) > 20, "foreign-currency transactions");
  assert.ok(
    count((item) => item.counterparty_name === null) > 100,
    "transactions without a counterparty",
  );
  assert.ok(count((item) => item.amount > 0) > 300, "credits");
  assert.ok(count((item) => item.source === "import") > 2000, "imported transactions in view");

  const lookalikes = Map.groupBy(shown, (item) =>
    [item.account, item.date, item.counterparty_name, item.amount, item.description].join("\u0000"),
  );
  assert.ok(
    [...lookalikes.values()].some((group) => group.length > 1),
    "identical-looking transactions on one day",
  );

  const firstSeen = Map.groupBy(of("bnka-personal", "api"), (record) =>
    record.first_seen.slice(0, 10),
  );
  assert.ok(!firstSeen.has("2025-07-08"), "a night without a sync");
});

test("the history starts on 12 January 2019", () => {
  // Mid-month on purpose: the first month is a partial one. The first booking is on the
  // start day or soon after it.
  const first = shown[0].date;
  assert.ok(first >= "2019-01-12" && first <= "2019-01-31", `starts on ${first}`);
});

// A card payment's first line of text ends in the country it was paid in.
const countryOf = (item: (typeof shown)[number]): string | null => {
  const isCard =
    item.code?.toUpperCase() === "BEA" ||
    ACCOUNTS[item.account as AccountKey].format === "card-export";
  return isCard ? (/ ([A-Z]{3})$/.exec(item.description.split("\n")[0])?.[1] ?? null) : null;
};

test("2020 has no card payment abroad", () => {
  // The music subscription is billed from Stockholm every month, wherever the household is.
  const abroad = (year: string) =>
    shown.filter(
      (item) =>
        item.date.startsWith(year) &&
        !item.description.startsWith("SPOTIFY ") &&
        (countryOf(item) ?? "NLD") !== "NLD",
    );
  assert.ok(abroad("2019").length > 10, "2019's trip abroad");
  assert.deepEqual(
    abroad("2020").map((item) => `${item.date} ${item.description}`),
    [],
  );
});

test("restaurants and bars take nothing during the lockdowns", () => {
  const goingOut = new Set<string>([...RESTAURANTS, ...BARS, ...TOM_BARS]);
  const inLockdown = (date: string): boolean =>
    LOCKDOWNS.some(([from, to]) => date >= iso(from) && date <= iso(to));
  const out = shown.filter(
    (item) => item.counterparty_name !== null && goingOut.has(item.counterparty_name),
  );
  assert.ok(out.length > 100, `only ${out.length} payments to restaurants and bars`);
  assert.deepEqual(
    out
      .filter((item) => inLockdown(item.date))
      .map((item) => `${item.date} ${item.counterparty_name}`),
    [],
  );
});

// Mirrors the steady rule of client/src/income/income.ts: steady when at least three quarters
// of the months are within 5% of their median.
const nearMedian = (cents: readonly number[]): number => {
  const sorted = cents.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  const median =
    sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return cents.filter((c) => 20 * Math.abs(c - median) <= Math.abs(median)).length;
};
const steady = (cents: readonly number[]): boolean => nearMedian(cents) * 4 >= cents.length * 3;

// The twelve complete months before the morning the screens treat as now.
const TWELVE_MONTHS = twelveMonthsBefore(MORNING_AFTER);

// Money in less money out over each twelve months, from the twelfth month on: the gap
// between the wall chart's two 12-month averages, twelve times over. They compare as their
// sums do.
const twelveMonthMargins = (inflow: readonly number[], outflow: readonly number[]): number[] =>
  inflow
    .slice(11)
    .map((_, i) =>
      inflow.slice(i, i + 12).reduce((sum, cents, j) => sum + cents - outflow[i + j], 0),
    );

const euros = (cents: number): string => `€${Math.round(cents / 100)}`;

// The least each margin below may come to, in cents a month.
const TOM_LAST_MARGIN = 15_000;
const OURS_MARGIN = 15_000;

const perMonth = (items: readonly (typeof shown)[number][], months: readonly string[]) =>
  months.map((month) =>
    items.filter((item) => item.date.startsWith(month)).reduce((sum, item) => sum + item.amount, 0),
  );

const fromAny = (names: readonly string[]) => (item: (typeof shown)[number]) =>
  item.amount > 0 && item.counterparty_name !== null && names.includes(item.counterparty_name);

// What the income chart counts for Mila's own lens: her salary, and the interest on her
// savings, on the accounts she owns alone.
test("Mila's income is steady", () => {
  const hers = new Set(
    Object.entries(CONFIG.accounts)
      .filter(([, account]) => account.owners?.length === 1 && account.owners[0] === "mila")
      .map(([key]) => key),
  );
  const income = shown.filter(
    (item) =>
      hers.has(item.account) &&
      (fromAny(EMPLOYERS)(item) || (item.amount > 0 && item.description.startsWith("Rente "))),
  );
  assert.ok(
    income.some((item) => item.description.startsWith("Rente ")),
    "no interest in the archive",
  );
  const months = perMonth(income, TWELVE_MONTHS);
  assert.ok(
    months.every((cents) => cents > 0),
    "a month without salary",
  );
  assert.ok(steady(months), months.join(", "));
  // With a margin: one more month off the median would not tip it.
  assert.ok(nearMedian(months) >= 10, `no margin: ${months.join(", ")}`);
});

test("Tom's client payments are flexible", () => {
  const clients = shown.filter((item) => item.account === "bnka-tom" && fromAny(CLIENTS)(item));
  const months = perMonth(clients, TWELVE_MONTHS);
  assert.ok(
    months.some((cents) => cents > 0),
    "no client paid in the twelve months",
  );
  assert.equal(steady(months), false, months.join(", "));
});

test("Tom's money in and out cross", () => {
  const tom = shown.filter((item) => item.account === "bnka-tom");
  assert.ok(tom.length > 0, "Tom's account has no transactions");
  const months = monthsFrom(tom[0].date.slice(0, 7), TWELVE_MONTHS[11]);
  const inflow = perMonth(
    tom.filter((item) => item.amount > 0),
    months,
  );
  const outflow = perMonth(
    tom.filter((item) => item.amount < 0),
    months,
  ).map((cents) => -cents);
  const higher = new Set(twelveMonthMargins(inflow, outflow).map(Math.sign));
  assert.ok(higher.has(1), "money in is never higher");
  assert.ok(higher.has(-1), "money out is never higher");
  // Where his wall chart ends, the last averaged month, more comes in than goes out, by a
  // margin a change elsewhere cannot use up unnoticed.
  const last = twelveMonthMargins(inflow, outflow).at(-1) ?? 0;
  assert.ok(
    last >= 12 * TOM_LAST_MARGIN,
    `money in is above money out in ${months.at(-1)} by only ${euros(last / 12)} a month`,
  );
});

// Whether a current account, from what it held when the history started, is ever overdrawn.
const overdrawnOn = (account: AccountKey, start: number): string[] => {
  let balance = start;
  const overdrawn: string[] = [];
  for (const item of shown
    .filter((candidate) => candidate.account === account)
    .toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    balance += item.amount;
    if (balance < 0) overdrawn.push(item.date);
  }
  return [...new Set(overdrawn)];
};

test("Tom never spends money he does not have", () => {
  assert.deepEqual(overdrawnOn("bnka-tom", TOM_BUFFER), []);
});

test("Mila never spends money she does not have", () => {
  assert.deepEqual(overdrawnOn("bnka-personal", MILA_BUFFER), []);
});

test("Tom's contribution comes from his own account", () => {
  const joint = new Set<string>(["bnka-joint", "bnkb-joint"]);
  assert.deepEqual(
    shown
      .filter(
        (item) => joint.has(item.account) && item.counterparty_account === "NL00BNKC0000000004",
      )
      .map((item) => `${item.account}/${item.id}`),
    [],
  );
  const jointIbans = new Set([ACCOUNTS["bnka-joint"].iban, ACCOUNTS["bnkb-joint"].iban]);
  const contributions = shown.filter(
    (item) =>
      item.account === "bnka-tom" &&
      item.amount < 0 &&
      item.counterparty_account !== null &&
      jointIbans.has(item.counterparty_account) &&
      item.description === "Bijdrage huishouden",
  );
  assert.deepEqual(
    contributions.map((item) => item.date.slice(0, 7)),
    monthsFrom("2019-02", iso(END).slice(0, 7)),
  );
});

const postings = simulate();
const yearOf = (posting: Posting): number => parts(posting.day).y;

test("the household's one-offs", () => {
  const oneOffs = postings.filter((posting) => posting.event.oneOff === true);
  const payments = (year: number, accounts: readonly AccountKey[]) =>
    oneOffs.filter(
      (posting) =>
        yearOf(posting) === year && accounts.includes(posting.account) && posting.event.cents < 0,
    );
  const joint: AccountKey[] = ["bnka-joint", "bnkb-joint"];
  assert.ok(
    payments(2023, joint).some((posting) => posting.event.party === "Autobedrijf Van Dijk"),
    "a car from the garage in 2023",
  );
  assert.ok(payments(2025, joint).length >= 2, "a kitchen in 2025");
  assert.ok(
    payments(2022, ["bnka-personal"]).some((posting) => posting.event.party === "Coolblue B.V."),
    "Mila's laptop in 2022",
  );
  const gift = oneOffs.filter(
    (posting) =>
      yearOf(posting) === 2024 && posting.account === "bnka-personal" && posting.event.cents > 0,
  );
  assert.equal(gift.length, 1, "a gift from Mila's parent in 2024");
  assert.match(gift[0].event.iban ?? "", /^NL00/);
  assert.ok(payments(2025, ["bnka-tom"]).length > 0, "Tom's bike in 2025");
  // A one-off is money that leaves or reaches the household, never a move between its own
  // accounts.
  const holders = new Set(Object.values(ACCOUNTS).map((account) => account.holder));
  assert.ok(oneOffs.every((posting) => !holders.has(posting.event.party ?? "")));
});

test("the joint savings never go below zero", () => {
  // The two savings accounts are one: the switch moves the balance from one to the other.
  let balance = 0;
  for (const posting of postings) {
    if (posting.account !== "bnka-joint-savings" && posting.account !== "bnkb-joint-savings") {
      continue;
    }
    balance += posting.event.cents;
    assert.ok(balance >= 0, `the joint savings are overdrawn on ${iso(posting.day)}`);
  }
});

// Ours as its wall chart counts it, approximately: over the accounts that Mila and Tom own
// together, money in is everything credited from outside them, Mila's and Tom's own accounts
// included, and money out is everything debited to outside them. Moves between them, and
// the card's settlement, are left out. Unlike the chart, it also counts what no rule has
// categorised yet.
const oursMargins = (keep: (posting: Posting) => boolean) => {
  const ours = new Set(
    Object.entries(CONFIG.accounts)
      .filter(([, account]) => account.owners?.toSorted().join("+") === "mila+tom")
      .map(([key]) => key),
  );
  const ourIbans = new Set([...ours].flatMap((key) => CONFIG.accounts[key].iban ?? []));
  const outside = postings.filter(
    (posting) =>
      ours.has(posting.account) &&
      !(posting.event.iban !== null && ourIbans.has(posting.event.iban)) &&
      posting.event.remittance[0] !== "Afrekening creditcard" &&
      keep(posting),
  );
  const months = monthsFrom(iso(postings[0].day).slice(0, 7), TWELVE_MONTHS[11]);
  const sums = (sign: 1 | -1): number[] => {
    const byMonth = Map.groupBy(
      outside.filter((posting) => Math.sign(posting.event.cents) === sign),
      (posting) => iso(posting.day).slice(0, 7),
    );
    return months.map((month) =>
      (byMonth.get(month) ?? []).reduce((sum, posting) => sum + sign * posting.event.cents, 0),
    );
  };
  return { months: months.slice(11), margins: twelveMonthMargins(sums(1), sums(-1)) };
};

test("Ours' averages cross with the one-offs, and not without them", () => {
  const withOneOffs = oursMargins(() => true);
  const crossed = withOneOffs.months.filter((_, i) => withOneOffs.margins[i] < 0);
  assert.ok(crossed.length > 0, "money out is never higher with the one-offs");
  assert.ok(
    withOneOffs.margins.some((margin) => margin > 0),
    "money in is never higher",
  );

  const without = oursMargins((posting) => posting.event.oneOff !== true);
  const least = Math.min(...without.margins);
  const at = without.months[without.margins.indexOf(least)];
  assert.ok(
    least >= 12 * OURS_MARGIN,
    `without the one-offs, money in is above money out by only ${euros(least / 12)} a month in ${at}`,
  );
});

test("the configuration satisfies the server", () => {
  assert.deepEqual(serverConfigProblems(CONFIG), []);
});

test("each fixture person logs in with their password", async () => {
  for (const [key, person] of Object.entries(PEOPLE)) {
    const entry = CONFIG.people?.[key];
    assert.ok(entry);
    assert.equal(entry.username, person.username);
    const hash = parseHash(entry.password);
    assert.ok(hash);
    assert.equal(await verifyPassword(person.password, hash), true);
    assert.equal(await verifyPassword(`${person.password}!`, hash), false);
  }
});
