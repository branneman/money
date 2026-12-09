import type { Match } from "@money/shared";
import { copy, matchWords } from "../copy.ts";
import { formatAmount, formatDate } from "../format.ts";
import { ownKeyOf } from "../transactions/flow.ts";

// `accountNumbers` is the account number of each of the person's own accounts, by key: a
// counterparty account that is one of them is named by its key, as the table names it.
export const describeMatch = (
  match: Match,
  names: ReadonlyMap<string, string>,
  accountNumbers: Readonly<Record<string, string>>,
): string => {
  const name = (key: string): string => names.get(key) ?? key;
  const account = (number: string): string => ownKeyOf(number, accountNumbers) ?? number;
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
      matchWords.counterpartyAccounts(match.counterparty_accounts.map(account).join(matchWords.or)),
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
