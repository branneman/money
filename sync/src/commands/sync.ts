// The nightly run: every consent, and every open account the API can reach through it. Then
// what waits in the inbox for every other account.
import { consentAt, consentName } from "../consent.ts";
import type { Context } from "../context.ts";
import { isExpected } from "../errors.ts";
import { banksWithOldState, oldStateMessage, readState } from "../state.ts";
import { timestampOf } from "../time.ts";
import { fetchable, fetchAccounts, NOTHING_FETCHED } from "./account.ts";
import type { FetchGroup } from "./account.ts";
import { sweep } from "./sweep.ts";

// `started` names the accounts whose fetch was begun. A consent that fails before fetching
// begins none, so every one of its accounts is swept.
type Outcome = { failed: string[]; newlyMissing: number; started: string[] };

const syncConsent = async (context: Context, group: FetchGroup, now: string): Promise<Outcome> => {
  const { settings, deps, log } = context;
  const name = consentName(group);
  const state = await readState(settings.stateDir, group);
  if (state === null) {
    deps.out(`${name}: no consent is stored. Run: auth ${name}`);
    return { failed: [name], newlyMissing: 0, started: [] };
  }
  const consent = consentAt(state.valid_until, now, settings.consentWarnDays);
  if (consent.expired) {
    // Known without asking, and a request would only spend one of the day's few.
    deps.out(`${name}: the consent has expired. Run: auth ${name}`);
    return { failed: [name], newlyMissing: 0, started: [] };
  }

  const failed: string[] = [];
  const covered: [string, string][] = [];
  for (const account of group.accounts) {
    const entry = state.accounts[account];
    if (entry === undefined) {
      failed.push(account);
      deps.out(`${account}: the stored consent does not cover it. Run: auth ${name}`);
    } else covered.push([account, entry.uid]);
  }
  const outcome = await fetchAccounts(context, group, covered, { attended: false });
  // A warning only. What alerts is `status`, which exits non-zero inside this window.
  if (consent.warn) {
    log("consent-expiring", {
      bank: group.bank,
      consent: group.consent,
      days: consent.daysLeft,
    });
  }
  return {
    failed: [...failed, ...outcome.failed],
    newlyMissing: outcome.newlyMissing,
    started: outcome.started,
  };
};

// Consents fail separately, and so do accounts. Everything that can be done is done, and
// only then does the run exit non-zero, naming what failed.
export const runSync = async (context: Context): Promise<number> => {
  const { config, deps, log } = context;
  const groups = fetchable(config);
  if (groups.length === 0) {
    // Every account closed is the one configuration in which nothing would ever merge what
    // waits, so the sweep comes first, and the run still stops as it would without it.
    const swept = await sweep(context, new Set());
    deps.out(NOTHING_FETCHED);
    if (swept.length > 0) deps.out(`failed: ${swept.join(", ")}`);
    return 1;
  }
  const now = timestampOf(deps.clock());
  const failed: string[] = [];
  const started = new Set<string>();
  let newlyMissing = 0;
  // A bank whose state is from before consents were per person fetches nothing: which consent
  // that state was given under is for the user to say. Said once for the bank, and every one
  // of its consents fails.
  const oldBanks = await banksWithOldState(
    context.settings.stateDir,
    new Set(groups.map((group) => group.bank)),
  );
  for (const bank of oldBanks) deps.out(oldStateMessage(bank));
  for (const group of groups) {
    if (oldBanks.has(group.bank)) {
      failed.push(consentName(group));
      continue;
    }
    try {
      const outcome = await syncConsent(context, group, now);
      failed.push(...outcome.failed);
      newlyMissing += outcome.newlyMissing;
      for (const account of outcome.started) started.add(account);
    } catch (error) {
      if (!isExpected(error)) throw error;
      const name = consentName(group);
      failed.push(name);
      deps.out(`${name}: ${error.message}`);
    }
  }
  failed.push(...(await sweep(context, started)));
  // An account passed over before the sweep can fail again in it. It is one account, named
  // once, where it first failed.
  const named = [...new Set(failed)];
  log("done", { failed: named.length, newly_missing: newlyMissing });
  if (named.length > 0) deps.out(`failed: ${named.join(", ")}`);
  return named.length > 0 || newlyMissing > 0 ? 1 : 0;
};
