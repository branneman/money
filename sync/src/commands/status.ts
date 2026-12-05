// Where each consent and each account stands. Reads the state only: no request, no lock.
import { consentAt, consentName } from "../consent.ts";
import type { Context } from "../context.ts";
import { banksWithOldState, oldStateMessage, readState } from "../state.ts";
import { dateOf, timestampOf } from "../time.ts";
import { fetchable, NOTHING_FETCHED } from "./account.ts";

// Exits non-zero when a person is needed: a consent that was never given, or one that has
// expired or will within the warning window. In production nobody reads a warning, so the
// exit code is the warning.
export const runStatus = async (context: Context): Promise<number> => {
  const { settings, config, deps } = context;
  const now = timestampOf(deps.clock());
  const groups = fetchable(config);
  if (groups.length === 0) {
    deps.out(NOTHING_FETCHED);
    return 1;
  }
  // State from before consents were per person stops its bank until the user renames it.
  const oldBanks = await banksWithOldState(
    settings.stateDir,
    new Set(groups.map((group) => group.bank)),
  );
  for (const bank of oldBanks) deps.out(oldStateMessage(bank));
  let attention = oldBanks.size > 0;
  for (const group of groups) {
    if (oldBanks.has(group.bank)) continue;
    const name = consentName(group);
    const state = await readState(settings.stateDir, group);
    if (state === null) {
      deps.out(`${name}: no consent is stored. Run: auth ${name}`);
      attention = true;
      continue;
    }
    const consent = consentAt(state.valid_until, now, settings.consentWarnDays);
    const until = dateOf(state.valid_until);
    if (consent.expired) {
      deps.out(`${name}: the consent expired on ${until}. Run: auth ${name}`);
    } else {
      const renew = consent.warn ? `. Run: auth ${name}` : "";
      deps.out(
        `${name}: the consent lasts until ${until}, ${consent.daysLeft} days from now${renew}`,
      );
    }
    if (consent.warn) attention = true;
    for (const account of group.accounts) {
      const last = state.accounts[account]?.last_success;
      deps.out(
        last === undefined
          ? `  ${account}: never fetched in full`
          : `  ${account}: last fetched in full on ${dateOf(last)}`,
      );
    }
  }
  return attention ? 1 : 0;
};
