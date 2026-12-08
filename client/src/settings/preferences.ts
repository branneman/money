// The preferences a change on the settings screen saves: the whole document, as the server
// takes it, with one lens's default changed. A default that no longer names an account of its
// lens is left out, since the server would refuse it, and it already means every account.
import { defaultAccountOf } from "@money/shared";
import type { OwnerSet, PreferencesDocument } from "@money/shared";

export const withDefaultAccount = (
  preferences: PreferencesDocument,
  lenses: readonly OwnerSet[],
  lensKey: string,
  account: string | null,
): PreferencesDocument => {
  const kept = lenses.flatMap((lens) => {
    const chosen = lens.key === lensKey ? account : defaultAccountOf(preferences, lens);
    return chosen === null ? [] : [[lens.key, chosen] as const];
  });
  return { version: preferences.version, defaultAccounts: Object.fromEntries(kept) };
};
