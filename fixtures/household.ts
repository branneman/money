// What the invented household did, day by day, in terms of roles: the joint account, the
// card, the savings. Which real account a role is on a given day is world.ts's business,
// and how a posting reached the archive is generate.ts's. Everything here is invented.
import {
  businessDayOnOrAfter,
  businessDayOnOrBefore,
  due,
  dutchDate,
  isWeekend,
  MONTHS,
  MS_PER_DAY,
  pad,
  parts,
  utcDay,
} from "./dates.ts";
import {
  card,
  CITY,
  clock,
  credit,
  debit,
  fakeIban,
  hash,
  ideal,
  indexed,
  internal,
  makeRng,
} from "./events.ts";
import type { Event, Rng } from "./events.ts";
import { freelanceLife, TOM_BUFFER } from "./freelance.ts";
import { ACCOUNTS, accountFor, ROLES, SWITCH } from "./world.ts";
import type { AccountKey, Role } from "./world.ts";

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

export const START = utcDay(2019, 1, 12);
export const END = utcDay(2026, 10, 6);

// The two lockdowns: restaurants and bars are closed, and takeaway is ordered more often.
export const LOCKDOWNS: readonly (readonly [number, number])[] = [
  [utcDay(2020, 3, 15), utcDay(2020, 5, 31)],
  [utcDay(2020, 10, 14), utcDay(2021, 6, 4)],
];
const inLockdown = (day: number): boolean =>
  LOCKDOWNS.some(([from, to]) => day >= from && day <= to);

// The morning after the fixtures' last night, 07:30 UTC, in ms: the instant the screens
// treat as now, which dates what they show from today, such as this year's totals.
export const MORNING_AFTER = (END + 1) * MS_PER_DAY + 7.5 * 3_600_000;

// ---------------------------------------------------------------------------
// Fixed costs and income
// ---------------------------------------------------------------------------

// What Mila's current account holds when the history starts. Balances never reach the
// archive.
export const MILA_BUFFER = 185_000;

const SALARY: Record<number, number> = {
  2019: 296_380,
  2020: 304_615,
  2021: 312_044,
  2022: 321_407,
  2023: 343_890,
  2024: 361_125,
  2025: 374_218,
  2026: 386_102,
};
// Mila's employers: the first until the job change, the second after it.
export const EMPLOYERS = ["Noordkade Software B.V.", "Stichting Digitaal Erfgoed Utrecht"] as const;
const JOB_CHANGE = utcDay(2024, 3, 1);
const HEALTH_PREMIUM: Record<number, number> = {
  2019: 23_160,
  2020: 23_940,
  2021: 24_750,
  2022: 25_590,
  2023: 27_780,
  2024: 29_700,
  2025: 31_650,
  2026: 32_610,
};
const ENERGY_ADVANCE: Record<number, number> = {
  2019: 13_400,
  2020: 13_750,
  2021: 14_200,
  2022: 18_900,
  2023: 26_500,
  2024: 19_800,
  2025: 17_600,
  2026: 18_100,
};
const GYM_START = utcDay(2021, 6, 7);
// From the first lockdown to the end of 2021, Mila works from home: fewer lunches out and
// fewer train journeys.
const HOME_WORKING = [utcDay(2020, 3, 15), utcDay(2021, 12, 31)] as const;
const worksFromHome = (day: number): boolean => day >= HOME_WORKING[0] && day <= HOME_WORKING[1];

// What each of Mila and Tom puts into the joint savings a month, toward the car and then
// the kitchen, until the kitchen is paid for. The car and the kitchen are one-offs, below.
const SAVING_TOWARD = 25_000;
const CAR = utcDay(2023, 3, 10);
const SAVING_UNTIL = utcDay(2025, 5, 1);
// What each puts into the new joint savings a month from the switch on.
const SAVING_BUFFER = 40_000;
// The one day Mila moves savings between her two savings accounts.
const SAVINGS_TO_SECOND = utcDay(2026, 8, 10);

type Trip = {
  start: number;
  days: number;
  country: string;
  city: string;
  currency: string;
  unitsPerEuro: number;
  operator: string;
  merchants: readonly (readonly [string, number, number])[];
};

const TRIPS: readonly Trip[] = [
  {
    start: utcDay(2019, 7, 20),
    days: 14,
    country: "ESP",
    city: "L ESTARTIT",
    currency: "EUR",
    unitsPerEuro: 1,
    operator: "Vacansoleil Camping Holidays B.V.",
    merchants: [
      ["MERCADONA", 15, 120],
      ["CONDIS", 8, 60],
      ["FORN DE PA SANT JORDI", 3, 14],
      ["RESTAURANT CAN PEP", 28, 95],
      ["REPSOL", 45, 90],
      ["AUTOPISTAS AP7", 8, 40],
    ],
  },
  // No trip abroad in 2020: a week in the south of the Netherlands instead.
  {
    start: utcDay(2020, 8, 8),
    days: 7,
    country: "NLD",
    city: "VALKENBURG",
    currency: "EUR",
    unitsPerEuro: 1,
    operator: "Roompot Vakanties B.V.",
    merchants: [
      ["Plus Valkenburg", 12, 85],
      ["Brasserie De Geul", 25, 80],
      ["Kabelbaan Valkenburg", 15, 40],
      ["Fietsverhuur Heuvelland", 18, 55],
      ["Vlaaierij Valkenburg", 5, 22],
    ],
  },
  {
    start: utcDay(2021, 8, 7),
    days: 14,
    country: "NLD",
    city: "DE KOOG",
    currency: "EUR",
    unitsPerEuro: 1,
    operator: "Landal GreenParks B.V.",
    merchants: [
      ["Jumbo De Koog", 12, 85],
      ["Strandpaviljoen Paal 17", 14, 70],
      ["TESO Bootdienst", 20, 45],
      ["Fietsverhuur Kikkert", 18, 60],
      ["IJssalon Labora", 4, 18],
    ],
  },
  {
    start: utcDay(2022, 7, 16),
    days: 14,
    country: "FRA",
    city: "VALLON PONT D ARC",
    currency: "EUR",
    unitsPerEuro: 1,
    operator: "Eurocamp Travel B.V.",
    merchants: [
      ["CARREFOUR MARKET", 15, 110],
      ["E.LECLERC", 20, 130],
      ["BOULANGERIE DU PONT", 3, 14],
      ["RESTAURANT LE CHARABIA", 30, 95],
      ["TOTALENERGIES", 45, 90],
      ["APRR AUTOROUTE", 8, 42],
    ],
  },
  {
    start: utcDay(2023, 7, 22),
    days: 14,
    country: "DNK",
    city: "SKAGEN",
    currency: "DKK",
    unitsPerEuro: 7.4512,
    operator: "Novasol A/S",
    merchants: [
      ["SUPERBRUGSEN", 15, 120],
      ["NETTO", 10, 75],
      ["SKAGEN FISKERESTAURANT", 35, 120],
      ["CIRCLE K", 45, 95],
      ["BAGERIET", 4, 20],
    ],
  },
  {
    start: utcDay(2024, 8, 3),
    days: 14,
    country: "ITA",
    city: "CANNOBIO",
    currency: "EUR",
    unitsPerEuro: 1,
    operator: "Eurocamp Travel B.V.",
    merchants: [
      ["COOP CANNOBIO", 15, 100],
      ["ESSELUNGA", 20, 120],
      ["GELATERIA DEL LAGO", 4, 16],
      ["TRATTORIA LA STREPPA", 30, 100],
      ["AUTOSTRADE PER L ITALIA", 6, 38],
      ["ENI STATION", 45, 90],
    ],
  },
  {
    start: utcDay(2025, 7, 12),
    days: 14,
    country: "GBR",
    city: "KESWICK",
    currency: "GBP",
    unitsPerEuro: 0.8531,
    operator: "Sykes Cottages Ltd",
    merchants: [
      ["BOOTHS", 15, 110],
      ["CO-OP FOOD", 8, 60],
      ["THE DOG AND GUN", 25, 85],
      ["NATIONAL TRUST", 10, 45],
      ["SHELL KESWICK", 45, 95],
    ],
  },
  {
    start: utcDay(2026, 7, 18),
    days: 14,
    country: "SWE",
    city: "SMOGEN",
    currency: "SEK",
    unitsPerEuro: 11.1834,
    operator: "Novasol A/S",
    merchants: [
      ["ICA NARA", 15, 110],
      ["COOP SMOGEN", 12, 90],
      ["SMOGENS FISKAUKTION", 20, 80],
      ["CIRCLE K", 45, 95],
      ["KAFFEDOPPET", 5, 22],
    ],
  },
];

const fixedRules = (r: Rng, day: number): Event[] => {
  const { y, m } = parts(day);
  const period = `${MONTHS[m - 1]} ${y}`;
  const events: Event[] = [];
  const quarterStart = [1, 4, 7, 10].includes(m);

  if (due(day, 1)) {
    const contribution = indexed(165_000, y, 0.04);
    events.push(
      ...internal(day, "personal", "joint", "standing", contribution, [
        "Bijdrage gezamenlijke rekening",
      ]),
    );
    events.push(
      ...internal(day, "tom", "joint", "standing", contribution, ["Bijdrage huishouden"]),
    );
    events.push(
      debit("joint", "Thuishaven Hypotheken B.V.", day < utcDay(2025, 6, 1) ? 118_542 : 124_317, [
        `Hypotheek ${period}`,
        "Leningnummer 0000000000",
      ]),
    );
    events.push(
      debit("joint", "Zilveren Kruis Zorgverzekeringen N.V.", HEALTH_PREMIUM[y], [
        `Premie zorgverzekering ${period}`,
        "2 verzekerden",
      ]),
    );
  }
  if (due(day, 2) && quarterStart) {
    const line = "Kosten gebruik betaalrekening inclusief 1 betaalpas";
    events.push({
      role: "personal",
      kind: "fee",
      cents: -indexed(675, y, 0.06),
      party: null,
      iban: null,
      remittance: [line],
    });
    events.push({
      role: "joint",
      kind: "fee",
      cents: -indexed(975, y, 0.06),
      party: null,
      iban: null,
      remittance: [line.replace("1 betaalpas", "2 betaalpassen")],
    });
  }
  // The newspaper is cancelled after June 2025.
  if (due(day, 3) && day < utcDay(2025, 7, 1)) {
    events.push(
      debit("joint", "DPG Media B.V.", indexed(3_400, y, 0.06), [
        "de Volkskrant digitaal + zaterdag",
        period,
      ]),
    );
  }
  if (due(day, 5)) {
    events.push(
      debit("personal", "NS Groep iz NS Reizigers", r.cents(15, worksFromHome(day) ? 60 : 170), [
        `NS Flex factuur ${period}`,
      ]),
    );
  }
  if (due(day, 9, "exact")) {
    events.push({
      role: "card",
      kind: "card",
      cents: day < utcDay(2023, 3, 1) ? -1_399 : -1_599,
      party: "NETFLIX.COM",
      iban: null,
      remittance: ["NETFLIX.COM AMSTERDAM NLD", `Pasvolgnr 001 ${dutchDate(day)} 03:12`],
    });
  }
  if (due(day, 15)) {
    events.push(
      debit("joint", "Odido Netherlands B.V.", 4_750 + 175 * (y - 2021 + (m >= 7 ? 1 : 0)), [
        `Internet en TV ${period}`,
      ]),
    );
  }
  if (due(day, 17, "exact")) {
    // The descriptor changes every month, as it does on real statements.
    const reference = hash(`spotify:${day}`).toString(16).toUpperCase().padStart(8, "0");
    const cents = day < utcDay(2023, 9, 1) ? 1_299 : day < utcDay(2025, 8, 1) ? 1_499 : 1_699;
    events.push({
      role: "card",
      kind: "card",
      cents: -cents,
      party: `Spotify P${reference}`,
      iban: null,
      remittance: [`SPOTIFY P${reference} STOCKHOLM SWE`, `Pasvolgnr 002 ${dutchDate(day)} 04:40`],
    });
  }
  if (due(day, 20)) {
    events.push(debit("personal", "Simyo", y < 2024 ? 1_250 : 1_400, [`Simyo factuur ${period}`]));
    if (quarterStart) {
      events.push(
        debit("joint", "Vitens N.V.", indexed(4_725, y, 0.03), [
          `Drinkwater voorschot kwartaal ${Math.ceil(m / 3)} ${y}`,
        ]),
      );
    }
  }
  if (due(day, 22)) {
    events.push(
      debit("joint", "Belastingdienst", indexed(3_800, y, 0.03), [
        "Motorrijtuigenbelasting",
        `Tijdvak ${period}`,
      ]),
    );
  }
  if (due(day, 24, "before")) {
    const employer = day < JOB_CHANGE ? EMPLOYERS[0] : EMPLOYERS[1];
    const holidayPay = m === 5 ? Math.round(SALARY[y] * 0.92) : 0;
    const yearEnd = m === 12 ? 118_000 + 4_000 * (y - 2021) : 0;
    const suffix = m === 5 ? " incl. vakantiegeld" : m === 12 ? " incl. eindejaarsuitkering" : "";
    events.push(
      credit(
        "personal",
        "transfer",
        employer,
        fakeIban(employer),
        SALARY[y] + holidayPay + yearEnd,
        [`Salaris ${period}${suffix}`],
      ),
    );
  }
  // The municipal tax is one payment a year, in March; the 25th falls on a weekend some years,
  // and then it is paid on the Monday.
  if (m === 3 && due(day, 25)) {
    events.push(
      debit("joint", "BghU", indexed(74_500, y, 0.05), [
        `Gemeentelijke belastingen ${y}`,
        "Aanslag",
      ]),
    );
  }
  // The water board's tax comes from the same office, in October, for another amount.
  if (m === 10 && due(day, 20)) {
    events.push(
      debit("joint", "BghU", indexed(29_800, y, 0.04), [`Waterschapsbelasting ${y}`, "Aanslag"]),
    );
  }
  if (due(day, 26)) {
    events.push(
      debit("joint", "Vattenfall Sales Nederland N.V.", ENERGY_ADVANCE[y], [
        `Termijnbedrag ${period}`,
        "Stroom en gas",
      ]),
    );
    events.push(
      ...internal(day, "personal", "personal-savings", "standing", y < 2024 ? 30_000 : 40_000, [
        "Sparen",
      ]),
    );
  }
  if (due(day, 27)) {
    events.push(
      debit("personal", "Stichting Artsen zonder Grenzen", y < 2023 ? 750 : 1_000, [
        "Maandelijkse donatie",
        "Dank voor uw steun",
      ]),
    );
  }
  // The package policy is paid monthly until December 2024, and once a year from January 2025.
  if (due(day, 28) && y < 2025) {
    events.push(
      debit("joint", "Centraal Beheer", indexed(8_635, y, 0.045), [
        "Pakketpolis",
        "Auto, inboedel en aansprakelijkheid",
      ]),
    );
  }
  if (m === 1 && due(day, 28) && y >= 2025) {
    events.push(
      debit("joint", "Centraal Beheer", indexed(8_635, y, 0.045) * 11, [
        "Pakketpolis",
        `Jaarpremie ${y}`,
      ]),
    );
  }
  // A one-off at a counterparty that also recurs: the camping guide, not the membership.
  if (day === businessDayOnOrAfter(utcDay(2024, 8, 14))) {
    events.push(debit("joint", "ANWB B.V.", 3_950, ["Campinggids 2025"]));
  }

  if (day >= GYM_START && (day - GYM_START) % 28 === 0) {
    events.push(
      debit("personal", "Basic-Fit Nederland B.V.", y < 2023 ? 2_499 : 2_999, [
        "Lidmaatschap Comfort",
        `Periode vanaf ${dutchDate(day)}`,
      ]),
    );
  }

  // Yearly items
  if (m === 1 && due(day, 8)) {
    events.push(
      debit("joint", "ANWB B.V.", indexed(10_450, y, 0.04), [`Wegenwacht Europa Standaard ${y}`]),
    );
  }
  if (m === 2 && due(day, 10)) {
    events.push(
      debit("personal", "Vereniging Natuurmonumenten", indexed(3_250, y, 0.03), [
        `Lidmaatschap ${y}`,
      ]),
    );
  }
  if (m === 3 && due(day, 14) && y > parts(START).y) {
    const settlement = (hash(`energy:${y}`) % 75_000) - 30_000;
    const lines = [`Jaarafrekening ${y - 1}`, "Stroom en gas"];
    const supplier = "Vattenfall Sales Nederland N.V.";
    events.push(
      settlement >= 0
        ? credit("joint", "transfer", supplier, fakeIban(supplier), settlement + 1_000, lines)
        : debit("joint", supplier, -settlement, lines),
    );
  }
  if (day === utcDay(y, 5, 10) + (hash(`tax:${y}`) % 60) && !isWeekend(day)) {
    events.push(
      credit(
        "joint",
        "transfer",
        "Belastingdienst",
        fakeIban("Belastingdienst"),
        38_000 + (hash(`refund:${y}`) % 70_000),
        [`Teruggaaf inkomstenbelasting ${y - 1}`],
      ),
    );
  }
  if (day === businessDayOnOrAfter(utcDay(y, 10, 8 + (hash(`apk:${y}`) % 10)))) {
    events.push(
      card(r, day, "joint", "Autobedrijf Van Dijk", r.cents(189, 640), {
        pas: "001",
        hours: [15, 17],
      }),
    );
  }
  for (const trip of TRIPS) {
    if (day === trip.start - 140) {
      events.push(
        ideal(r, "joint", trip.operator, r.cents(950, 1_900), [
          `Boeking ${pad(r.int(0, 9_999_999), 7)}`,
          `Aankomst ${dutchDate(trip.start)}`,
        ]),
      );
    }
  }
  // Each saves toward the car, then the kitchen, straight into the joint savings.
  if (due(day, 2) && day < SAVING_UNTIL) {
    const line = day < CAR ? "Sparen auto" : "Sparen keuken";
    for (const from of ["personal", "tom"] as const) {
      events.push(...internal(day, from, "joint-savings", "standing", SAVING_TOWARD, [line]));
    }
  }
  if (day >= SWITCH) {
    if (due(day, 1))
      events.push(...internal(day, "personal", "second-personal", "standing", 15_000, ["Zakgeld"]));
    if (due(day, 2)) {
      events.push(
        ...internal(day, "second-personal", "second-savings", "standing", 5_000, ["Sparen"]),
      );
      // From the switch, each saves a buffer into the new joint savings again.
      for (const from of ["personal", "tom"] as const) {
        events.push(
          ...internal(day, from, "joint-savings", "standing", SAVING_BUFFER, ["Sparen buffer"]),
        );
      }
    }
  }
  // Once, Mila moves some of her savings to her second savings account.
  if (day === SAVINGS_TO_SECOND) {
    events.push(
      ...internal(day, "personal-savings", "second-savings", "transfer", 50_000, [
        "Naar tweede spaarrekening",
      ]),
    );
  }
  return events;
};

// ---------------------------------------------------------------------------
// One-offs
// ---------------------------------------------------------------------------

const KITCHEN = "Keukenhuis Lunetten B.V.";
const FITTER = "Keukenmontage De Bilt V.O.F.";
const PARENT = "H.J. Visser";
const BIKE_SHOP = "Rijwielhandel Twijnstraat";

// What the household bought, or was given, once. Each joint one is paid for from the joint
// savings, moved to the joint account the day before. From a stream of randomness of their
// own, so that they leave the other draws as they were.
const oneOffs = (): Map<number, Event[]> => {
  const r = makeRng(20230310);
  const once = (event: Event): Event => ({ ...event, oneOff: true });
  const invoice = (party: string, cents: number, lines: string[]): Event =>
    once({
      role: "joint",
      kind: "transfer",
      cents: -cents,
      party,
      iban: fakeIban(party),
      remittance: lines,
    });
  const paid = (day: number, event: Event): [number, Event[]][] => [
    [
      day - 1,
      internal(day - 1, "joint-savings", "joint", "transfer", -event.cents, [event.remittance[1]]),
    ],
    [day, [event]],
  ];
  const laptop = utcDay(2022, 9, 26);
  const gift = utcDay(2024, 11, 20);
  const bike = utcDay(2025, 9, 13);
  const all: [number, Event[]][] = [
    [laptop, [once(ideal(r, "personal", "Coolblue B.V.", 139_900, ["Bestelling 902341785"]))]],
    ...paid(
      CAR,
      invoice("Autobedrijf Van Dijk", 1_895_000, [
        "Factuur 2023-0187",
        "Aankoop auto, inruil verrekend",
      ]),
    ),
    [
      gift,
      [
        once(
          credit("personal", "transfer", PARENT, fakeIban(PARENT), 600_000, [
            "Schenking",
            "Liefs, papa en mama",
          ]),
        ),
      ],
    ],
    ...paid(
      utcDay(2025, 1, 17),
      invoice(KITCHEN, 400_000, ["Order 25-0042", "Aanbetaling keuken"]),
    ),
    ...paid(
      utcDay(2025, 3, 14),
      invoice(KITCHEN, 1_425_000, ["Order 25-0042", "Restbetaling keuken bij levering"]),
    ),
    ...paid(utcDay(2025, 4, 11), invoice(FITTER, 264_000, ["Factuur 2025-031", "Montage keuken"])),
    [bike, [once(card(r, bike, "tom", BIKE_SHOP, 184_900, { hours: [10, 17] }))]],
  ];
  const byDay = new Map<number, Event[]>();
  for (const [day, events] of all) byDay.set(day, [...(byDay.get(day) ?? []), ...events]);
  return byDay;
};

// What the new joint savings pay for, now and then, by a transfer to the joint account: the
// summer's holiday, the day before it starts, and a cost, the day before it is paid. Not
// one-offs: the costs that come irregularly, which the savings are for. From a stream of
// randomness of their own.
const fromTheJointSavings = (): Map<number, Event[]> => {
  const r = makeRng(20260717);
  const moved = (day: number, cents: number, line: string): [number, Event[]] => [
    day,
    internal(day, "joint-savings", "joint", "transfer", cents, [line]),
  ];
  const holiday = utcDay(2026, 7, 17);
  const garage = "Autobedrijf Van Dijk";
  const car = utcDay(2026, 8, 21);
  const washer = utcDay(2026, 9, 15);
  const all: [number, Event[]][] = [
    moved(holiday, 150_000, "Vakantie Zweden"),
    moved(car - 1, 74_250, "Onderhoud en remblokken"),
    [
      car,
      [
        {
          role: "joint",
          kind: "transfer",
          cents: -74_250,
          party: garage,
          iban: fakeIban(garage),
          remittance: ["Factuur 2026-0611", "Onderhoud en remblokken"],
        },
      ],
    ],
    moved(washer - 1, 64_900, "Wasmachine"),
    [washer, [ideal(r, "joint", "Coolblue B.V.", 64_900, ["Bestelling 926104377", "Wasmachine"])]],
  ];
  return new Map(all);
};

// ---------------------------------------------------------------------------
// Day-to-day spending
// ---------------------------------------------------------------------------

// Repeats are weights. Case and store numbers vary the way terminal names do.
const GROCERS = [
  "Albert Heijn 1411",
  "Albert Heijn 1411",
  "Albert Heijn 1411",
  "ALBERT HEIJN 8563",
  "Albert Heijn 8563",
  "Jumbo Utrecht Kanaalstraat",
  "Jumbo Utrecht Kanaalstraat",
  "JUMBO FOODMARKT",
  "Lidl 286 Utrecht",
  "Lidl 286 Utrecht",
  "Ekoplaza Nachtegaalstraat",
  "Dirk vd Broek fil4018",
] as const;
const SATURDAY_MARKET = [
  "Kaasboer Van Rijn",
  "Bakkerij Blom",
  "Groenteman Vredenburg",
  "Vishandel De Zeester",
] as const;
const DRUGSTORES = [
  "Kruidvat 7124",
  "Etos 7781",
  "KRUIDVAT 7124",
  "Apotheek Wittevrouwen",
] as const;
const FUEL = ["Shell Station Kardinaal", "Tango Utrecht", "TINQ Utrecht", "BP Lunetten"] as const;
const HOME = [
  "GAMMA Utrecht",
  "Praxis 132",
  "IKEA Utrecht",
  "Action 1087",
  "HEMA EV143",
  "Intratuin Utrecht",
  "Blokker 392",
] as const;
export const RESTAURANTS = [
  "Restaurant De Zwaan",
  "Pizzeria Il Pozzo",
  "Eetcafe De Poort",
  "Sushi Lombok",
  "Brasserie Ledig Erf",
  "CCV*Cafe Olivier",
  "Zettle_*Foodhal Vaartsche",
] as const;
const LUNCH = [
  "AH to go 5802",
  "Bakker Bart 214",
  "Koffiebar De Ontmoeting",
  "Broodje Ben",
  "SumUp *Soepkar",
] as const;
export const BARS = [
  "Cafe De Zaak",
  "Kafe Belgie",
  "Stadsbrouwerij Oproer",
  "CCV*Cafe Olivier",
  "Bioscoop Springhaver",
] as const;
const CLOTHING = [
  "H&M 0412",
  "UNIQLO Utrecht",
  "Decathlon Utrecht",
  "Van Haren 153",
  "WE Fashion 71",
] as const;
const ONLINE: readonly (readonly [string, number, number])[] = [
  ["bol.com b.v.", 8, 120],
  ["bol.com b.v.", 8, 120],
  ["Modehuis Online B.V.", 25, 160],
  ["Coolblue B.V.", 30, 650],
  ["Stichting Derdengelden Webwinkels", 10, 90],
  ["Betaalhuis N.V.", 10, 140],
  ["Boekhandel Savannah Bay", 12, 45],
];
const FRIENDS = [
  "J. Smits",
  "L. de Boer",
  "S. Yilmaz",
  "R. Koster",
  "N. El Amrani",
  "P. Hendriks",
] as const;
const PAYMENT_REQUEST_REASONS = [
  "Etentje",
  "Cadeau Lotte",
  "Boodschappen weekend",
  "Bioscoop",
  "Borrel",
  "Concertkaartjes",
  "Lunch",
  "Benzine",
] as const;
const PAYMENT_REQUEST = "INZ BETAALVERZOEK";

type Schedule = (day: number, event: Event) => void;

const paymentRequestLines = (r: Rng): string[] => [
  `Verzoek ID ${pad(r.int(0, 999_999), 6)}${pad(r.int(0, 999_999), 6)}`,
  r.pick(PAYMENT_REQUEST_REASONS),
  r.pick(FRIENDS),
];

const dailyRules = (r: Rng, day: number, schedule: Schedule): Event[] => {
  const { y, m, wd } = parts(day);
  const prices = 1.035 ** (y - 2021);
  const festive = m === 12 ? 1.35 : 1;
  const workday = wd >= 1 && wd <= 5;
  const events: Event[] = [];

  // Joint account: the household
  const groceryChance = wd === 6 ? 0.85 : wd === 0 ? 0.35 : 0.6;
  if (r.chance(groceryChance)) {
    const visits = r.chance(0.18) ? 2 : 1;
    for (let visit = 0; visit < visits; visit++) {
      events.push(
        card(
          r,
          day,
          "joint",
          r.pick(GROCERS),
          r.cents(6 * prices, (wd === 6 ? 150 : 75) * prices),
          { hours: [8, 20] },
        ),
      );
    }
  }
  if (wd === 6 && r.chance(0.55)) {
    const stalls = r.int(1, 3);
    for (let stall = 0; stall < stalls; stall++) {
      events.push(
        card(r, day, "joint", r.pick(SATURDAY_MARKET), r.cents(4 * prices, 28 * prices), {
          hours: [9, 13],
        }),
      );
    }
  }
  if (r.chance(0.07))
    events.push(card(r, day, "joint", r.pick(DRUGSTORES), r.cents(4 * prices, 38 * prices)));
  if (r.chance(0.045))
    events.push(
      card(r, day, "joint", r.pick(FUEL), r.cents(42 * prices, 88 * prices), { hours: [7, 21] }),
    );
  if (r.chance(0.045 * festive))
    events.push(card(r, day, "joint", r.pick(HOME), r.cents(6 * prices, 190 * prices)));
  const lockdown = inLockdown(day);
  if (r.chance(lockdown ? 0 : wd >= 5 ? 0.12 : 0.04)) {
    events.push(
      card(r, day, "joint", r.pick(RESTAURANTS), r.cents(28 * prices, 115 * prices), {
        hours: [18, 22],
      }),
    );
  }
  if (r.chance((wd === 0 || wd >= 5 ? 0.09 : 0.03) * (lockdown ? 2 : 1))) {
    events.push(
      ideal(r, "joint", "Thuisbezorgd.nl via Takeaway.com", r.cents(19 * prices, 48 * prices), [
        "Thuisbezorgd.nl bestelling",
      ]),
    );
  }
  if (r.chance(0.012)) {
    // A dentist's bill, and the insurer paying most of it back a week or two later.
    const bill = r.cents(45, 260);
    events.push(
      ideal(r, "joint", "Infomedics B.V.", bill, [
        "Tandartspraktijk Wittevrouwen",
        `Factuur ${pad(r.int(0, 99_999_999), 8)}`,
      ]),
    );
    if (r.chance(0.7)) {
      const insurer = "Zilveren Kruis Zorgverzekeringen N.V.";
      schedule(
        businessDayOnOrAfter(day + r.int(6, 15)),
        credit("joint", "transfer", insurer, fakeIban(insurer), Math.round(bill * 0.75), [
          "Vergoeding declaratie",
          `Declaratienummer ${pad(r.int(0, 999_999_999), 9)}`,
        ]),
      );
    }
  }
  if (r.chance(0.02)) {
    events.push(
      card(
        r,
        day,
        "joint",
        r.pick(["Q-Park Vredenburg", "P+R Westraven", "Parkeren Gemeente Utrecht"]),
        r.cents(2, 24),
      ),
    );
  }

  // Personal account
  if (workday && r.chance(worksFromHome(day) ? 0.15 : 0.5)) {
    const canteen = day < JOB_CHANGE ? "Bedrijfsrestaurant Noordkade" : "Kantine Erfgoedhuis";
    const place = r.chance(0.4) ? canteen : r.pick(LUNCH);
    const lunch = card(r, day, "personal", place, r.cents(2.8 * prices, 13 * prices), {
      hours: [11, 14],
    });
    events.push(lunch);
    // Two purchases that look exactly alike on the same day are still two purchases.
    if (r.chance(0.05)) events.push({ ...lunch, remittance: [...lunch.remittance] });
  }
  if (r.chance(lockdown ? 0 : wd >= 5 ? 0.22 : 0.06)) {
    events.push(
      card(r, day, "personal", r.pick(BARS), r.cents(6 * prices, 62 * prices), { hours: [17, 23] }),
    );
  }
  if (r.chance(0.03 * festive))
    events.push(card(r, day, "personal", r.pick(CLOTHING), r.cents(15 * prices, 150 * prices)));
  if (r.chance(0.05 * festive)) {
    const [shop, min, max] = r.pick(ONLINE);
    const cents = r.cents(min * prices, max * prices);
    events.push(ideal(r, "personal", shop, cents, [`Bestelling ${pad(r.int(0, 999_999_999), 9)}`]));
    if (r.chance(0.12)) {
      const refund = r.chance(0.6) ? cents : Math.round(cents * 0.4);
      schedule(
        businessDayOnOrAfter(day + r.int(4, 14)),
        credit("personal", "transfer", shop, fakeIban(shop), refund, [
          "Terugbetaling retour",
          `Bestelling ${pad(r.int(0, 999_999_999), 9)}`,
        ]),
      );
    }
  }
  if (r.chance(0.035)) {
    events.push({
      role: "personal",
      kind: "ideal",
      cents: -r.cents(5, 48),
      party: PAYMENT_REQUEST,
      iban: fakeIban(PAYMENT_REQUEST),
      remittance: paymentRequestLines(r),
    });
  }
  if (r.chance(0.03)) {
    events.push(
      credit(
        "personal",
        "transfer",
        PAYMENT_REQUEST,
        fakeIban(PAYMENT_REQUEST),
        r.cents(5, 60),
        paymentRequestLines(r),
      ),
    );
  }
  if (r.chance(0.012)) {
    const cents = r.pick([2_000, 5_000, 5_000, 10_000]);
    events.push({
      role: "personal",
      kind: "atm",
      cents: -cents,
      party: "Geldmaat Vredenburg",
      iban: null,
      remittance: [
        `Geldmaat Vredenburg ${CITY} NLD`,
        `Pasvolgnr 003 ${dutchDate(day)} ${clock(r, 9, 22)}`,
      ],
    });
  }
  if ((day - START) % 41 === 17) {
    events.push(
      card(r, day, "personal", "Kapsalon Knip & Co", indexed(2_800, y, 0.05), { hours: [9, 17] }),
    );
  }
  if (day >= SWITCH && r.chance(0.12)) {
    events.push(card(r, day, "second-personal", r.pick(LUNCH), r.cents(3 * prices, 14 * prices)));
  }
  return events;
};

const tripRules = (r: Rng, day: number, trip: Trip): Event[] => {
  const abroad = (role: Role): Event => {
    const [terminal, min, max] = r.pick(trip.merchants);
    const cents = r.cents(min, max);
    const event = card(r, day, role, terminal, cents, {
      country: trip.country,
      city: trip.city,
      hours: [8, 22],
    });
    if (trip.currency === "EUR") return event;
    return {
      ...event,
      exchange: {
        unit_currency: "EUR",
        exchange_rate: trip.unitsPerEuro.toFixed(4),
        rate_type: "SPOT",
        contract_identification: null,
        instructed_amount: {
          currency: trip.currency,
          amount: (Math.round(cents * trip.unitsPerEuro) / 100).toFixed(2),
        },
      },
    };
  };
  const events: Event[] = [];
  const purchases = r.int(1, 4);
  for (let purchase = 0; purchase < purchases; purchase++) events.push(abroad("joint"));
  if (r.chance(0.3)) events.push(abroad("card"));
  return events;
};

// Keeps balances inside a believable band, the way people move money around at the end
// of the month. Balances never reach the archive; they only steer these transfers.
const balancingRules = (day: number, balances: Record<Role, number>): Event[] => {
  const events: Event[] = [];
  const { y, m } = parts(day);
  // The year's interest, on whatever the savings hold, credited on its last business day.
  // The new joint savings are credited each quarter instead, below.
  if (day === businessDayOnOrBefore(utcDay(y, 12, 31))) {
    const yearly =
      day < SWITCH
        ? (["personal-savings", "joint-savings", "second-savings"] as const)
        : (["personal-savings", "second-savings"] as const);
    for (const role of yearly) {
      const cents = balances[role] > 0 ? Math.round(balances[role] * 0.012) : 0;
      if (cents > 0) {
        events.push({
          role,
          kind: "interest",
          cents,
          party: null,
          iban: null,
          remittance: [`Rente ${y}`],
        });
      }
    }
  }
  // The new joint savings' interest, on a positive balance, on each quarter's last business
  // day: a quarter of the year's rate.
  const quarter = [3, 6, 9, 12].indexOf(m) + 1;
  if (
    day >= SWITCH &&
    quarter > 0 &&
    day === businessDayOnOrBefore(utcDay(y, m + 1, 0)) &&
    balances["joint-savings"] > 0
  ) {
    events.push({
      role: "joint-savings",
      kind: "interest",
      cents: Math.round(balances["joint-savings"] * 0.003),
      party: null,
      iban: null,
      remittance: [`Rente ${quarter}e kwartaal ${y}`],
    });
  }
  if (due(day, 27) && balances.card < 0) {
    events.push(
      ...internal(day, "joint", "card", "debit", -balances.card, ["Afrekening creditcard"]),
    );
  }
  if (!due(day, 28)) return events;

  let personal = balances.personal;
  if (balances.joint < 60_000) {
    const topUp = Math.ceil((100_000 - balances.joint) / 10_000) * 10_000;
    events.push(
      ...internal(day, "personal", "joint", "transfer", topUp, ["Aanvulling huishoudpot"]),
    );
    personal -= topUp;
  } else if (balances.joint > 400_000) {
    events.push(...internal(day, "joint", "joint-savings", "transfer", 150_000, ["Buffer"]));
  }
  // The contribution to the joint account leaves on the 1st, so this has to cover it and
  // the rest of the month until payday.
  if (personal > 380_000) {
    const extra = Math.floor((personal - 330_000) / 5_000) * 5_000;
    events.push(
      ...internal(day, "personal", "personal-savings", "transfer", extra, ["Extra sparen"]),
    );
  } else if (personal < 250_000) {
    const back = Math.ceil((300_000 - personal) / 25_000) * 25_000;
    events.push(
      ...internal(day, "personal-savings", "personal", "transfer", back, ["Van spaarrekening"]),
    );
  }
  return events;
};

export type Posting = { day: number; account: AccountKey; event: Event };

// What moves on the day the second bank is added: the card is settled, and the joint
// account and its savings are emptied into their successors, the savings through the joint
// account.
const switchEvents = (balances: Record<AccountKey, number>): Event[] => {
  const transfer = (from: AccountKey, to: AccountKey, cents: number): Event[] => {
    const lines = ["Saldo overboeken"];
    return [
      {
        role: "joint",
        account: from,
        kind: "transfer",
        cents: -cents,
        party: ACCOUNTS[to].holder,
        iban: ACCOUNTS[to].iban ?? null,
        remittance: lines,
      },
      {
        role: "joint",
        account: to,
        kind: "transfer",
        cents,
        party: ACCOUNTS[from].holder,
        iban: ACCOUNTS[from].iban ?? null,
        remittance: lines,
      },
    ];
  };
  const move = (from: AccountKey, to: AccountKey): Event[] =>
    transfer(from, to, Math.max(balances[from], 25_000));
  const owed = -balances["bnka-card"];
  const settle: Event[] =
    owed <= 0
      ? []
      : [
          {
            role: "joint",
            account: "bnka-joint",
            kind: "debit",
            cents: -owed,
            party: ACCOUNTS["bnka-card"].holder,
            iban: null,
            remittance: ["Afrekening creditcard"],
          },
          {
            role: "card",
            account: "bnka-card",
            kind: "debit",
            cents: owed,
            party: ACCOUNTS["bnka-joint"].holder,
            iban: ACCOUNTS["bnka-joint"].iban ?? null,
            remittance: ["Afrekening creditcard"],
          },
        ];
  // The old joint savings reach the new one through the joint account, which passes on what
  // came in before it is emptied itself.
  const savings = Math.max(balances["bnka-joint-savings"], 25_000);
  return [
    ...settle,
    ...transfer("bnka-joint-savings", "bnka-joint", savings),
    ...transfer("bnka-joint", "bnkb-joint-savings", savings),
    ...move("bnka-joint", "bnkb-joint"),
  ];
};

// What the household did, and what each account held, and was credited as interest, at the
// end of the last day. Balances never reach the archive; the tests compare against them.
export type Simulation = {
  postings: Posting[];
  balances: Record<AccountKey, number>;
  interest: Record<AccountKey, number>;
};

const zeroPerAccount = (): Record<AccountKey, number> =>
  Object.fromEntries(Object.keys(ACCOUNTS).map((key) => [key, 0])) as Record<AccountKey, number>;

export const simulation = (): Simulation => {
  const r = makeRng(20261007);
  const balances = zeroPerAccount();
  const interest = zeroPerAccount();
  balances["bnka-personal"] = MILA_BUFFER;
  balances["bnka-joint"] = 124_000;
  balances["bnka-tom"] = TOM_BUFFER;
  const tom = freelanceLife(20190301);
  const oneOffsByDay = oneOffs();
  const fromSavingsByDay = fromTheJointSavings();
  const scheduled = new Map<number, Event[]>();
  const postings: Posting[] = [];

  const schedule: Schedule = (day, event) => {
    scheduled.set(day, [...(scheduled.get(day) ?? []), event]);
  };
  const post = (day: number, event: Event): void => {
    const account = event.account ?? accountFor(event.role, day);
    balances[account] += event.cents;
    if (event.kind === "interest") interest[account] += event.cents;
    postings.push({ day, account, event });
  };
  const byRole = (day: number): Record<Role, number> =>
    Object.fromEntries(ROLES.map((role) => [role, balances[accountFor(role, day)]])) as Record<
      Role,
      number
    >;

  for (let day = START; day <= END; day++) {
    if (day === SWITCH) for (const event of switchEvents(balances)) post(day, event);
    const trip = TRIPS.find(
      (candidate) => day >= candidate.start && day < candidate.start + candidate.days,
    );
    const events = [
      ...(scheduled.get(day) ?? []),
      ...fixedRules(r, day),
      ...(trip ? tripRules(r, day, trip) : dailyRules(r, day, schedule)),
      ...tom(day, { lockdown: inLockdown(day), away: trip !== undefined }),
      ...(oneOffsByDay.get(day) ?? []),
      ...(fromSavingsByDay.get(day) ?? []),
    ];
    for (const event of events) post(day, event);
    for (const event of balancingRules(day, byRole(day))) post(day, event);
  }
  return { postings, balances, interest };
};

export const simulate = (): Posting[] => simulation().postings;
