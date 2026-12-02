import type { Transaction } from "../archive/normalise.ts";

// The one cleanup of text: phrase conditions, the inbox's counterparty key and the
// suggestion all use it, so their counts agree. Lowercase, digits removed, every run of
// anything that is not a letter or a combining mark made one space, trimmed.
export const cleanText = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\p{Nd}/gu, "")
    .replace(/[^\p{L}\p{M}]+/gu, " ")
    .trim();

// Whole words: the cleaned phrase, padded with a space each side, is a substring of the
// cleaned text padded the same way. A phrase that cleans to nothing never matches.
export const phraseMatches = (phrase: string, text: string): boolean => {
  const cleanPhrase = cleanText(phrase);
  if (cleanPhrase === "") return false;
  return ` ${cleanText(text)} `.includes(` ${cleanPhrase} `);
};

export const counterpartyKey = (transaction: Transaction): string | null => {
  if (transaction.counterparty_name === null) return null;
  const key = cleanText(transaction.counterparty_name);
  return key === "" ? null : key;
};
