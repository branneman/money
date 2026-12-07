import { minorUnits } from "@money/shared";

export const LOCALE = "en-GB";
export const MINUS = "−";

export type AmountOptions = { symbol?: boolean; sign?: "negative" | "always" };

// An amount in the smallest unit, in the British form: €1,240.50, with a real minus first.
export const formatAmount = (
  amount: number,
  currency: string,
  { symbol = true, sign = "negative" }: AmountOptions = {},
): string => {
  const digits = minorUnits(currency);
  const absolute = Math.abs(amount) / 10 ** digits;
  const format = new Intl.NumberFormat(
    LOCALE,
    symbol
      ? { style: "currency", currency, currencyDisplay: "narrowSymbol" }
      : { minimumFractionDigits: digits, maximumFractionDigits: digits },
  );
  const prefix = amount < 0 ? MINUS : amount > 0 && sign === "always" ? "+" : "";
  return prefix + format.format(absolute);
};

// An amount in a column where money in and out share the column: a sign on each, and no
// euro sign, which the column carries. Any other currency keeps its symbol, so a row in
// dollars never reads as euros.
export const formatColumnAmount = (amount: number, currency: string): string =>
  formatAmount(amount, currency, { symbol: currency !== "EUR", sign: "always" });

// A count of things, grouped in thousands: 1,240.
export const formatCount = (n: number): string => n.toLocaleString(LOCALE);

// Our own month names, so no ICU version can print "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthName = (month: string | undefined): string => MONTHS[Number(month) - 1] ?? "";

// "2026-11-24" as "24 Nov 2026", read from the text so no time zone moves it.
export const formatDate = (iso: string): string => {
  const [year, month, day] = iso.split("-");
  return `${Number(day)} ${monthName(month)} ${year}`;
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
  const [year, number] = month.split("-");
  return `${monthName(number)} ${year}`;
};
