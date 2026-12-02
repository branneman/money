import { minorUnits } from "@money/shared";

export const LOCALE = "nl-NL";

// An amount in the smallest unit, shown as money in its currency.
export const formatAmount = (amount: number, currency: string): string =>
  new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(
    amount / 10 ** minorUnits(currency),
  );
