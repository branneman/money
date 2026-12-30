import { savingsMovements, view } from "@money/shared";
import type { Config, SavingsMovement } from "@money/shared";
import { readArchive } from "@money/shared/node";

// The one place the server reads accounts the person does not read. A savings account's
// movements are found on the other accounts too (a deposit made from the other person's own
// account is a row there), so every configured account is read and normalised whole, in
// memory: the view needs an account whole to drop a transaction both the import and the API
// hold. Only the movements of the savings accounts asked for leave this function: no other row,
// and no other field of a row (no description, no counterparty's name), is returned.
export const savingsOf = async (
  dataDir: string,
  config: Config,
  savings: readonly string[],
): Promise<Record<string, SavingsMovement[]>> => {
  if (savings.length === 0) return {};
  const records = (await readArchive(dataDir)).filter((record) =>
    Object.hasOwn(config.accounts, record.account),
  );
  return savingsMovements(view(records, config), config, savings);
};
