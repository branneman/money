import { view } from "@money/shared";
import type { Config, Transaction } from "@money/shared";
import { readArchive } from "@money/shared/node";

// The transactions of the accounts asked for, in the view. The archive is cut to those
// accounts before anything is normalised, so nothing of any other account is worked on,
// let alone sent.
export const transactionsOf = async (
  dataDir: string,
  config: Config,
  accounts: readonly string[],
): Promise<Transaction[]> => {
  const wanted = new Set(accounts);
  const records = (await readArchive(dataDir)).filter((record) => wanted.has(record.account));
  return view(records, config.imports);
};
