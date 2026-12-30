// Tom's working life, on the account he holds alone: a freelancer whose clients pay his
// invoices weeks after the work, his own spending, and the VAT on what he invoiced. The
// monthly contribution to the joint account is household.ts's, with the other fixed costs.
// Everything here is invented.
import { businessDayOnOrAfter, due, MONTHS, pad, parts, utcDay } from "./dates.ts";
import { card, credit, debit, fakeIban, hash, indexed, makeRng } from "./events.ts";
import type { Event, Rng } from "./events.ts";

// What the account holds when the history starts, so that no stretch of the story needs
// money Tom does not have. Balances never reach the archive. Income tax is left out of his
// story on purpose, so his balance only grows.
export const TOM_BUFFER = 1_200_000;

// Each client, and how many days it takes to pay an invoice: two to eight weeks in all.
type Client = { name: string; pays: readonly [number, number] };
const LINDEGRACHT: Client = { name: "Lindegracht Digitaal B.V.", pays: [14, 24] };
const VAARTSCHE: Client = { name: "Vaartsche Werkplaats B.V.", pays: [25, 40] };
const KROMME_RIJN: Client = { name: "Kromme Rijn Uitgevers B.V.", pays: [20, 45] };
const OUDEGRACHT: Client = { name: "Oudegracht Mobiliteit B.V.", pays: [40, 56] };
const CLIENT_LIST = [LINDEGRACHT, VAARTSCHE, KROMME_RIJN, OUDEGRACHT] as const;
export const CLIENTS: readonly string[] = CLIENT_LIST.map((client) => client.name);

// Work from this month on is invoiced. Earlier invoices were paid before the history starts.
const FIRST_WORK = { y: 2018, m: 10 };
const LAST_WORK = { y: 2026, m: 10 };

// Little work comes in from February to September 2023.
const LEAN = [utcDay(2023, 2, 1), utcDay(2023, 9, 30)] as const;
// One large project, from March to June 2025, invoiced at its end. Little else fits beside it.
const PROJECT = {
  client: OUDEGRACHT,
  from: utcDay(2025, 3, 1),
  to: utcDay(2025, 6, 30),
  net: 2_240_000,
  line: "Project reisplanner maart t/m juni 2025",
};

const VAT_RATE = 0.21;
// What the phone and the software cost a month, VAT included; Tom deducts their VAT.
const phone = (y: number): number => indexed(2_750, y, 0.03);
const software = (y: number): number => (y < 2022 ? 6_049 : y < 2025 ? 6_655 : 7_259);

type Invoice = { client: Client; number: string; net: number; line: string; issued: number };

// A raise in 2026 keeps his margin above what he now saves into the joint savings.
const hourlyRate = (y: number): number => indexed(y >= 2026 ? 8_800 : 8_000, y, 0.04);

// The invoices for one month's work, sent on the last day of the month.
const monthInvoices = (r: Rng, y: number, m: number, next: () => string): Invoice[] => {
  const first = utcDay(y, m, 1);
  const issued = utcDay(y, m + 1, 0);
  const job = (client: Client, hours: number, line: string): Invoice => ({
    client,
    number: next(),
    net: hours * hourlyRate(y),
    line,
    issued,
  });
  const ordinary = `Werkzaamheden ${MONTHS[m - 1]} ${y}`;
  const quiet =
    (first >= LEAN[0] && first <= LEAN[1]) || (first >= PROJECT.from && first <= PROJECT.to);
  const invoices: Invoice[] = [];
  if (quiet) {
    if (r.chance(0.3)) invoices.push(job(r.pick(CLIENT_LIST), r.int(6, 20), ordinary));
  } else {
    const clients = r.pick([0, 1, 1, 1, 2, 2]);
    const others = [...CLIENT_LIST];
    for (let count = 0; count < clients; count++) {
      const client = others.splice(r.int(0, others.length - 1), 1)[0];
      invoices.push(job(client, r.int(10, 48), ordinary));
    }
  }
  if (issued === PROJECT.to) {
    invoices.push({
      client: PROJECT.client,
      number: next(),
      net: PROJECT.net,
      line: PROJECT.line,
      issued,
    });
  }
  return invoices;
};

// Every invoice from the first month of work to the last, numbered per year.
const allInvoices = (r: Rng): Invoice[] => {
  const invoices: Invoice[] = [];
  for (let month = 0; ; month++) {
    const { y, m } = parts(utcDay(FIRST_WORK.y, FIRST_WORK.m + month, 1));
    if (y > LAST_WORK.y || (y === LAST_WORK.y && m > LAST_WORK.m)) return invoices;
    let count = invoices.filter((invoice) => parts(invoice.issued).y === y).length;
    invoices.push(...monthInvoices(r, y, m, () => `${y}-${pad(++count, 3)}`));
  }
};

const gross = (net: number): number => Math.round(net * (1 + VAT_RATE));

// The VAT for the quarter before the month `day` falls in: what Tom charged on the
// quarter's invoices, less what he paid on his phone and software. Nothing when it comes
// to nothing.
const vatFor = (invoices: readonly Invoice[], day: number): Event[] => {
  const { y, m } = parts(day);
  const from = utcDay(y, m - 3, 1);
  const to = utcDay(y, m, 0);
  const { y: year, m: firstMonth } = parts(from);
  const quarter = Math.floor((firstMonth - 1) / 3) + 1;
  const charged = invoices
    .filter((invoice) => invoice.issued >= from && invoice.issued <= to)
    .reduce((sum, invoice) => sum + Math.round(invoice.net * VAT_RATE), 0);
  const deducted = Math.round(((phone(year) + software(year)) * 3 * VAT_RATE) / (1 + VAT_RATE));
  const owed = charged - deducted;
  if (owed <= 0) return [];
  return [
    {
      role: "tom",
      kind: "transfer",
      cents: -owed,
      party: "Belastingdienst",
      iban: fakeIban("Belastingdienst"),
      remittance: [
        `Omzetbelasting ${quarter}e kwartaal ${year}`,
        `Betalingskenmerk ${pad(hash(`vat:${year}:${quarter}`), 16)}`,
      ],
    },
  ];
};

const LUNCH = ["Koffiebar De Ontmoeting", "Broodje Ben", "Lunchroom Het Werkhuis"] as const;
// Restaurants and bars are closed during the lockdowns; household.ts says when.
export const TOM_BARS = ["Kafe Belgie", "Stadsbrouwerij Oproer", "Cafe Het Pakhuis"] as const;
const CLOTHING = ["UNIQLO Utrecht", "Decathlon Utrecht", "WE Fashion 71"] as const;

// Whether the bars are closed, and whether Tom is away on the household's holiday, which
// stops his spending in town.
type Circumstances = { lockdown: boolean; away: boolean };

// Tom's days, from a stream of randomness of their own, so that his life leaves the rest
// of the household's draws as they were. Returns what happens on a day.
export const freelanceLife = (
  seed: number,
): ((day: number, circumstances: Circumstances) => Event[]) => {
  const r = makeRng(seed);
  const invoices = allInvoices(r);
  const paidOn = Map.groupBy(invoices, (invoice) =>
    businessDayOnOrAfter(invoice.issued + r.int(...invoice.client.pays)),
  );

  return (day, { lockdown, away }) => {
    const { y, m, wd } = parts(day);
    const period = `${MONTHS[m - 1]} ${y}`;
    const prices = 1.035 ** (y - 2021);
    const events: Event[] = (paidOn.get(day) ?? []).map((invoice) =>
      credit(
        "tom",
        "transfer",
        invoice.client.name,
        fakeIban(invoice.client.name),
        gross(invoice.net),
        [`Factuur ${invoice.number}`, invoice.line],
      ),
    );
    if (due(day, 6)) {
      events.push(
        debit("tom", "Adobe Systems Software Ireland Ltd", software(y), [
          `Creative Cloud ${period}`,
        ]),
      );
    }
    if (due(day, 18)) {
      events.push(debit("tom", "Vodafone Libertel B.V.", phone(y), [`Factuur mobiel ${period}`]));
    }
    if (due(day, 28, "before") && [1, 4, 7, 10].includes(m)) events.push(...vatFor(invoices, day));

    if (away) return events;
    const workday = wd >= 1 && wd <= 5;
    if (workday && r.chance(0.25)) {
      events.push(
        card(r, day, "tom", r.pick(LUNCH), r.cents(3 * prices, 14 * prices), { hours: [11, 14] }),
      );
    }
    if (!lockdown && r.chance(wd >= 5 ? 0.15 : 0.04)) {
      events.push(
        card(r, day, "tom", r.pick(TOM_BARS), r.cents(6 * prices, 55 * prices), {
          hours: [17, 23],
        }),
      );
    }
    if (r.chance(0.02)) {
      events.push(card(r, day, "tom", r.pick(CLOTHING), r.cents(20 * prices, 140 * prices)));
    }
    return events;
  };
};
