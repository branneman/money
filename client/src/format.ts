import { minorUnits } from "@money/shared";

export const LOCALE = "en-GB";
export const MINUS = "−";

export type AmountOptions = { symbol?: boolean; sign?: "negative" | "always" };

// Making a number format costs far more than using one, and a table formats two amounts a
// row, so each is made once per currency, with or without its symbol, and kept.
const formats = new Map<string, Intl.NumberFormat>();

const formatOf = (currency: string, symbol: boolean, digits: number): Intl.NumberFormat => {
  const key = `${currency}${symbol ? "+" : "-"}`;
  const known = formats.get(key);
  if (known !== undefined) return known;
  const made = new Intl.NumberFormat(
    LOCALE,
    symbol
      ? { style: "currency", currency, currencyDisplay: "narrowSymbol" }
      : { minimumFractionDigits: digits, maximumFractionDigits: digits },
  );
  formats.set(key, made);
  return made;
};

// An amount in the smallest unit, in the British form: €1,240.50, with a real minus first.
export const formatAmount = (
  amount: number,
  currency: string,
  { symbol = true, sign = "negative" }: AmountOptions = {},
): string => {
  const digits = minorUnits(currency);
  const absolute = Math.abs(amount) / 10 ** digits;
  const prefix = amount < 0 ? MINUS : amount > 0 && sign === "always" ? "+" : "";
  return prefix + formatOf(currency, symbol, digits).format(absolute);
};

// An amount in a column where money in and out share the column: a sign on each, and no
// euro sign, which the column carries. Any other currency keeps its symbol, so a row in
// dollars never reads as euros.
export const formatColumnAmount = (amount: number, currency: string): string =>
  formatAmount(amount, currency, { symbol: currency !== "EUR", sign: "always" });

// Euros in cents, rounded half away from zero to whole euros: 654, −75, or €1,431 with its
// symbol. Zero is "0"; the caller shows a dash where nothing happened.
export const formatWholeEuros = (
  cents: number,
  { symbol = false }: { symbol?: boolean } = {},
): string => {
  const whole = Math.floor((Math.abs(cents) + 50) / 100);
  const prefix = cents < 0 && whole > 0 ? MINUS : "";
  return `${prefix}${symbol ? "€" : ""}${formatCount(whole)}`;
};

// A count of things, grouped in thousands: 1,240.
export const formatCount = (n: number): string => n.toLocaleString(LOCALE);

// Our own month names, so no ICU version can print "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const monthIndex = (month: string): number => {
  if (!/^(0[1-9]|1[0-2])$/.test(month)) throw new Error("a month to show is not a month");
  return Number(month) - 1;
};

const monthName = (month: string): string => MONTHS[monthIndex(month)];

const parseMonth = (month: string): { year: string; number: string } => {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (match === null) throw new Error("a month to show is not a month");
  monthIndex(match[2]);
  return { year: match[1], number: match[2] };
};

// "2026-11-24" as "24 Nov 2026", read from the text so no time zone moves it.
export const formatDate = (iso: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match === null) throw new Error("a date to show is not a date");
  return `${Number(match[3])} ${monthName(match[2])} ${match[1]}`;
};

// A trip's days, short: "11 – 18 Oct" within a month, "18 Jul – 1 Aug" within a year, the dates
// in full across a New Year, and one day alone as "11 Oct".
export const formatDateRange = (from: string, to: string): string => {
  const first = formatDate(from).split(" ");
  const last = formatDate(to).split(" ");
  if (from === to) return `${first[0]} ${first[1]}`;
  if (first[2] !== last[2]) return `${formatDate(from)} – ${formatDate(to)}`;
  if (first[1] !== last[1]) return `${first[0]} ${first[1]} – ${last[0]} ${last[1]}`;
  return `${first[0]} – ${last[0]} ${last[1]}`;
};

// A trip's days as the pieces a sentence is made of: the first day, with its year only when the
// last day is in another, the last day in full, and whether it is one day alone. The words round
// them are the copy's: "20 Jul" and "2 Aug 2019", or "28 Dec 2025" and "3 Jan 2026".
export type TripDays = { first: string; last: string; single: boolean };

export const formatTripDays = (from: string, to: string): TripDays => {
  const first = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from);
  if (first === null) throw new Error("a date to show is not a date");
  const last = formatDate(to);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return {
    first: sameYear ? `${Number(first[3])} ${monthName(first[2])}` : formatDate(from),
    last,
    single: from === to,
  };
};

// "24 Nov" in this year, "24 Nov 2025" in another.
export const formatShortDate = (iso: string, thisYear: number): string =>
  iso.startsWith(`${thisYear}-`) ? formatDate(iso).slice(0, -5) : formatDate(iso);

// A UTC time, "2026-11-24T02:10:00Z", as "24 Nov 2026, 03:10" on the reader's own clock.
export const formatDateTime = (timestamp: string): string => {
  const time = new Date(timestamp);
  if (Number.isNaN(time.getTime())) throw new Error("a time to show is not a time");
  const two = (n: number): string => String(n).padStart(2, "0");
  const day = `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
  return `${formatDate(day)}, ${two(time.getHours())}:${two(time.getMinutes())}`;
};

// "2026-11" as "Nov 2026".
export const formatMonth = (month: string): string => {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (match === null) throw new Error("a month to show is not a month");
  return `${monthName(match[2])} ${match[1]}`;
};

// "2026-11" as "Nov".
export const formatMonthShort = (month: string): string => monthName(parseMonth(month).number);

// "2026-11" as "November".
export const formatMonthName = (month: string): string =>
  MONTHS_LONG[monthIndex(parseMonth(month).number)];

// "2026-11" as "November 2026".
export const formatMonthLong = (month: string): string => {
  const { year, number } = parseMonth(month);
  return `${MONTHS_LONG[monthIndex(number)]} ${year}`;
};

// "2026-12-01" as "1 December" in this year, "1 December 2025" in another.
export const formatDayLong = (iso: string, thisYear: number): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match === null) throw new Error("a date to show is not a date");
  const day = `${Number(match[3])} ${MONTHS_LONG[monthIndex(match[2])]}`;
  return Number(match[1]) === thisYear ? day : `${day} ${match[1]}`;
};

// A place in an order, in figures: 1st, 2nd, 3rd, 4th, 11th, 21st.
export const formatOrdinal = (n: number): string => {
  const tens = n % 100;
  const last = n % 10;
  const suffix =
    tens >= 11 && tens <= 13
      ? "th"
      : last === 1
        ? "st"
        : last === 2
          ? "nd"
          : last === 3
            ? "rd"
            : "th";
  return `${formatCount(n)}${suffix}`;
};
