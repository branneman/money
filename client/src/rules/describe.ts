import type { Match } from "@money/shared";
import { copy, matchWords } from "../copy.ts";
import { formatAmount, formatDate } from "../format.ts";
import { householdAccountOf } from "../household.ts";
import type { Household } from "../household.ts";

// A counterparty account that is one of the household's is named by its key under its owners,
// the accounts of one set of owners together, in the order the first of each appears; anyone
// else's stays as stored, in its place. A rule read beside the list says them the same way.
export const accountsWords = (numbers: readonly string[], household: Household): string => {
  const items: ({ owners: string[]; keys: string[] } | string)[] = [];
  for (const number of numbers) {
    const account = householdAccountOf(number, household);
    if (account === null) {
      items.push(number);
      continue;
    }
    const group = items.find(
      (item): item is { owners: string[]; keys: string[] } =>
        typeof item !== "string" && item.owners.join("+") === account.owners.join("+"),
    );
    if (group === undefined) items.push({ owners: account.owners, keys: [account.key] });
    else group.keys.push(account.key);
  }
  return items
    .map((item) =>
      typeof item === "string"
        ? item
        : matchWords.ownedAccounts(item.owners, item.keys.join(matchWords.or)),
    )
    .join(matchWords.or);
};

export const describeMatch = (
  match: Match,
  names: ReadonlyMap<string, string>,
  household: Household,
): string => {
  const name = (key: string): string => names.get(key) ?? key;
  const quoted = (list: readonly string[]): string =>
    list.map(matchWords.quote).join(matchWords.or);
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
    phrases.push(
      matchWords.counterpartyAccounts(accountsWords(match.counterparty_accounts, household)),
    );
  if (match.description_contains !== undefined)
    phrases.push(matchWords.descriptionContains(quoted(match.description_contains)));
  if (match.description !== undefined)
    phrases.push(matchWords.descriptionMatches(match.description));
  if (match.amount_min !== undefined)
    phrases.push(matchWords.amountAtLeast(formatAmount(match.amount_min, "EUR")));
  if (match.amount_max !== undefined)
    phrases.push(matchWords.amountAtMost(formatAmount(match.amount_max, "EUR")));
  if (match.date_from !== undefined && match.date_to !== undefined)
    phrases.push(matchWords.fromTo(formatDate(match.date_from), formatDate(match.date_to)));
  else if (match.date_from !== undefined)
    phrases.push(matchWords.from(formatDate(match.date_from)));
  else if (match.date_to !== undefined) phrases.push(matchWords.to(formatDate(match.date_to)));
  if (match.takes_from !== undefined)
    phrases.push(matchWords.takesOver(match.takes_from.map(name).join(matchWords.list)));
  return phrases.length === 0 ? copy.matchesEverything : phrases.join(matchWords.phrases);
};
