// What the sync remembers between runs: per consent, the session and what each account it
// fetches has reached. Rebuildable by running auth again, and never backed up, since it holds a live
// session id.
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import { ACCOUNT_KEY, isObject, isText, isTimestamp } from "@money/shared";
import { writeAtomic } from "@money/shared/node";

import { consentName } from "./consent.ts";
import type { ConsentRef } from "./consent.ts";
import { isJson } from "./enablebanking/responses.ts";
import { SyncError } from "./errors.ts";

export type AccountState = {
  // The bank's id for the account under the current session. It changes with every consent.
  uid: string;
  // The start of the last fetch that was received in full and written. Absent until then.
  last_success?: string;
  // Ids of stored records the last window fetch should have returned and did not.
  missing: string[];
};

export type ConsentState = {
  session_id: string;
  valid_until: string;
  accounts: Record<string, AccountState>;
};

const isAccountState = (value: unknown): value is AccountState =>
  isObject(value) &&
  isText(value.uid) &&
  (value.last_success === undefined ||
    (typeof value.last_success === "string" && isTimestamp(value.last_success))) &&
  Array.isArray(value.missing) &&
  value.missing.every(isText);

const isConsentState = (value: unknown): value is ConsentState =>
  isObject(value) &&
  isText(value.session_id) &&
  typeof value.valid_until === "string" &&
  isTimestamp(value.valid_until) &&
  isObject(value.accounts) &&
  Object.entries(value.accounts).every(
    ([key, account]) => ACCOUNT_KEY.test(key) && isAccountState(account),
  );

// Neither key can hold a dot, so the name is never ambiguous.
const pathOf = (stateDir: string, ref: ConsentRef): string =>
  join(stateDir, `${ref.bank}.${ref.consent}.json`);

export const readState = async (
  stateDir: string,
  ref: ConsentRef,
): Promise<ConsentState | null> => {
  let text: string;
  try {
    text = await readFile(pathOf(stateDir, ref), "utf8");
  } catch (error) {
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  // Text that is not JSON gets the same refusal as any other state the sync did not write.
  const parsed: unknown = isJson(text) ? JSON.parse(text) : null;
  if (!isConsentState(parsed)) {
    const name = consentName(ref);
    throw new SyncError(
      `the stored state of ${name} is not what the sync wrote. Remove it and run: auth ${name}`,
    );
  }
  return parsed;
};

// Whether the one file a bank had before consents were per person is still there. Nothing
// reads it any more, and under that name it would sit unnoticed beside the files that
// replaced it, holding a live session.
export const hasOldState = async (stateDir: string, bank: string): Promise<boolean> => {
  try {
    await stat(join(stateDir, `${bank}.json`));
    return true;
  } catch (error) {
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
};

// Of the given banks, those whose old file is still there, in the order given.
export const banksWithOldState = async (
  stateDir: string,
  banks: Iterable<string>,
): Promise<Set<string>> => {
  const found = new Set<string>();
  for (const bank of banks) if (await hasOldState(stateDir, bank)) found.add(bank);
  return found;
};

// The old file is the session of whoever last ran auth, so renamed for their consent it is
// that consent's state, and only the bank's other consents need the user at the bank.
export const oldStateMessage = (bank: string): string =>
  `${bank}: state from before consents were per person is stored for this bank. ` +
  `Rename ${bank}.json to ${bank}.<consent>.json, for the consent it was given under, ` +
  "and run auth for the bank's other consents.";

export const writeState = (stateDir: string, ref: ConsentRef, state: ConsentState): Promise<void> =>
  writeAtomic(pathOf(stateDir, ref), `${JSON.stringify(state, null, 2)}\n`);

// The state after an authorisation. The session and every uid are new. What an account had
// already reached is kept, so a renewal continues from the last success instead of asking
// for the whole history again.
export const renewed = (
  previous: ConsentState | null,
  session: { sessionId: string; validUntil: string },
  uids: Readonly<Record<string, string>>,
): ConsentState => ({
  session_id: session.sessionId,
  valid_until: session.validUntil,
  accounts: Object.fromEntries(
    Object.keys(uids)
      .toSorted()
      .map((account): [string, AccountState] => {
        const before = previous?.accounts[account];
        return [
          account,
          {
            uid: uids[account],
            ...(before?.last_success === undefined ? {} : { last_success: before.last_success }),
            missing: before?.missing ?? [],
          },
        ];
      }),
  ),
});

export const withSuccess = (
  state: ConsentState,
  account: string,
  started: string,
  missing: readonly string[],
): ConsentState => ({
  ...state,
  accounts: {
    ...state.accounts,
    [account]: { uid: state.accounts[account].uid, last_success: started, missing: [...missing] },
  },
});
