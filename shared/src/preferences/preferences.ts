// What one person has chosen for themselves in the app, kept on the server so every device of
// theirs agrees: for now, the account the transactions screen opens on, per lens. A lens with
// no default opens on every account.
import type { Parsed } from "../categories/validate.ts";
import { OWNER_SET_KEY } from "../categories/owner-sets.ts";
import type { OwnerSet } from "../categories/owner-sets.ts";
import { ACCOUNT_KEY } from "../archive/record.ts";

export type PreferencesDocument = {
  version: number;
  // By lens key, the account key it opens on.
  defaultAccounts: Record<string, string>;
};

export const EMPTY_PREFERENCES: PreferencesDocument = { version: 0, defaultAccounts: {} };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The shape alone: whether the lenses and accounts are the person's is a matter for a change.
export const parsePreferences = (value: unknown): Parsed<PreferencesDocument> => {
  if (!isObject(value))
    return { ok: false, problems: ["preferences: the document is not an object"] };
  const problems: string[] = [];
  if (!Object.keys(value).every((key) => key === "version" || key === "defaultAccounts"))
    problems.push("preferences: the document has a key that is not known");
  const { version, defaultAccounts } = value;
  if (!Number.isSafeInteger(version) || (version as number) < 0)
    problems.push("preferences: version is not a whole number from 0");
  if (!isObject(defaultAccounts)) {
    problems.push("preferences: defaultAccounts is not an object");
  } else {
    for (const [lens, account] of Object.entries(defaultAccounts)) {
      if (!OWNER_SET_KEY.test(lens))
        problems.push("preferences: a default account is for a lens key that is not well formed");
      if (typeof account !== "string" || !ACCOUNT_KEY.test(account))
        problems.push("preferences: a default account is not an account key");
    }
  }
  return problems.length > 0
    ? { ok: false, problems }
    : {
        ok: true,
        value: {
          version: version as number,
          defaultAccounts: { ...(defaultAccounts as Record<string, string>) },
        },
      };
};

// What a save may not hold: a default for a lens that is not the person's, or one whose
// account is not in that lens.
export const preferencesChangeProblems = (
  proposed: PreferencesDocument,
  lenses: readonly OwnerSet[],
): string[] =>
  Object.entries(proposed.defaultAccounts).flatMap(([key, account]) => {
    const lens = lenses.find((set) => set.key === key);
    if (lens === undefined)
      return ["preferences: a default account is for a lens that is not yours"];
    return lens.accounts.includes(account)
      ? []
      : ["preferences: a default account is not one of its lens's accounts"];
  });

// The account a lens opens on, or null for every account: no default, or one whose account
// has left the lens since it was chosen.
export const defaultAccountOf = (
  preferences: PreferencesDocument,
  lens: OwnerSet,
): string | null => {
  const account = preferences.defaultAccounts[lens.key];
  return account !== undefined && lens.accounts.includes(account) ? account : null;
};
