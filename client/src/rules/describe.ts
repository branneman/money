import type { Match } from "@money/shared";
import { copy, matchWords } from "../copy.ts";

export const describeMatch = (match: Match, names: ReadonlyMap<string, string>): string => {
  const name = (key: string): string => names.get(key) ?? key;
  const quoted = (list: readonly string[]): string => list.map((p) => `"${p}"`).join(matchWords.or);
  const phrases: string[] = [];
  if (match.accounts !== undefined)
    phrases.push(matchWords.account(match.accounts.map(name).join(matchWords.or)));
  if (match.direction !== undefined)
    phrases.push(match.direction === "in" ? matchWords.moneyIn : matchWords.moneyOut);
  if (match.counterparty_contains !== undefined)
    phrases.push(matchWords.counterpartyContains(quoted(match.counterparty_contains)));
  if (match.counterparty_name !== undefined)
    phrases.push(matchWords.counterpartyMatches(match.counterparty_name));
  if (match.counterparty_accounts !== undefined)
    phrases.push(matchWords.counterpartyAccounts(match.counterparty_accounts.join(matchWords.or)));
  if (match.description_contains !== undefined)
    phrases.push(matchWords.descriptionContains(quoted(match.description_contains)));
  if (match.description !== undefined)
    phrases.push(matchWords.descriptionMatches(match.description));
  if (match.amount_min !== undefined) phrases.push(matchWords.amountAtLeast(match.amount_min));
  if (match.amount_max !== undefined) phrases.push(matchWords.amountAtMost(match.amount_max));
  if (match.date_from !== undefined && match.date_to !== undefined)
    phrases.push(matchWords.fromTo(match.date_from, match.date_to));
  else if (match.date_from !== undefined) phrases.push(matchWords.from(match.date_from));
  else if (match.date_to !== undefined) phrases.push(matchWords.to(match.date_to));
  if (match.takes_from !== undefined)
    phrases.push(matchWords.takesOver(match.takes_from.map(name).join(", ")));
  return phrases.length === 0 ? copy.matchesEverything : phrases.join("; ");
};
