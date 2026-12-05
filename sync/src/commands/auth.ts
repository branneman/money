// Starts or renews one consent at one bank, then fetches. Interactive: the user approves
// at the bank and pastes back the address the browser was sent to.
import { plainIban } from "@money/shared";
import type { Config } from "@money/shared";

import { consentName } from "../consent.ts";
import type { ConsentRef } from "../consent.ts";
import type { Context } from "../context.ts";
import { isExpected, SyncError } from "../errors.ts";
import { readRedirect } from "../redirect.ts";
import { hasOldState, oldStateMessage, readState, renewed, writeState } from "../state.ts";
import { dateOf, timestampOf } from "../time.ts";
import { fetchable, fetchAccounts, readAhead } from "./account.ts";

// What the user is told when the consent is stored and the fetch that followed is not
// whole. The nightly sync goes on, unattended: for an account with no success yet it stores
// what the bank then serves, and fails, every night until auth completes with the user
// present.
const consentStored = (ref: ConsentRef, unfetched: readonly string[]): string =>
  `The consent is stored. Not fetched in full: ${unfetched.join(", ")}. ` +
  `Run auth ${consentName(ref)} again now: only then can the bank be asked for the whole history. ` +
  "Until then the nightly sync stores only what the bank serves unattended, and fails.";

// Closes a session at the bank. Returns null when it is closed, and otherwise the reason it
// was not, for the caller to print: a bank that refuses is not a failure of the command.
// An error nobody expected is not that, and stops the command.
const closeSession = async (context: Context, sessionId: string): Promise<string | null> => {
  try {
    await context.client.closeSession(sessionId);
    return null;
  } catch (error) {
    if (!isExpected(error)) throw error;
    return error.message;
  }
};

// The session ids the other consents of the bank have stored. Their state is read as the
// sync reads it, so state it cannot use stops auth before the user goes to the bank.
const sessionsOfOtherConsents = async (context: Context, ref: ConsentRef): Promise<Set<string>> => {
  const { settings, config } = context;
  const ids = new Set<string>();
  for (const other of config.banks[ref.bank].consents ?? []) {
    if (other === ref.consent) continue;
    const state = await readState(settings.stateDir, { bank: ref.bank, consent: other });
    if (state !== null) ids.add(state.session_id);
  }
  return ids;
};

// What `auth <bank>` says when no consent was given: the consents the bank lists, which are
// keys of the configuration. What was typed is not repeated: it may be anything.
export const missingConsent = (config: Config, bank: string): SyncError => {
  if (!Object.hasOwn(config.banks, bank)) {
    return new SyncError("that bank is not in the configuration");
  }
  const consents = config.banks[bank].consents ?? [];
  if (consents.length === 0) {
    return new SyncError(`${bank} has no consents configured, so there is nothing to authorise`);
  }
  return new SyncError(
    `auth needs a consent: auth ${bank} <consent>, where <consent> is one of: ${consents.join(", ")}`,
  );
};

// `showIbans` is the one place an iban is printed, and only because it was asked for: a
// sandbox bank's test accounts are not known beforehand, and the configuration needs them.
export const runAuth = async (
  context: Context,
  bank: string,
  consent: string,
  showIbans = false,
): Promise<number> => {
  const { settings, config, client, deps, log } = context;
  // What was typed is not repeated: it may be anything.
  if (!Object.hasOwn(config.banks, bank)) {
    throw new SyncError("that bank is not in the configuration");
  }
  if (!(config.banks[bank].consents ?? []).includes(consent)) {
    throw new SyncError(`that consent is not in the configuration for ${bank}`);
  }
  const ref: ConsentRef = { bank, consent };
  const name = consentName(ref);
  // Only the consent's own accounts. Another consent's account in this one, such as a joint
  // account both people see, is fetched through the consent the configuration names for it.
  const accounts =
    fetchable(config).find((group) => group.bank === bank && group.consent === consent)?.accounts ??
    [];
  if (accounts.length === 0) {
    throw new SyncError(
      `${name} has no open account with an iban, so there is nothing to authorise`,
    );
  }
  // Read first, so that state the sync cannot use is found before the user goes to the bank.
  if (await hasOldState(settings.stateDir, bank)) throw new SyncError(oldStateMessage(bank));
  const previous = await readState(settings.stateDir, ref);
  // The sessions the bank's other consents fetch through. A bank that hands back the session
  // it already holds may hand back another person's, and no session one of them stores is
  // ever closed here: that would end their consent.
  const heldByOthers = await sessionsOfOtherConsents(context, ref);
  // And so is an archive or an inbox the fetch could not read.
  for (const account of accounts) await readAhead(context, account);

  const { aspsp } = config.banks[bank];
  const listed = await client.findAspsp(aspsp.name, aspsp.country);
  if (listed === null) {
    throw new SyncError(
      `${bank}: Enable Banking lists no bank under the configured name and country. Run banks <country> for the names it lists; the name must match exactly.`,
    );
  }
  const required = listed.requiredPsuHeaders.join(", ");
  deps.out(`PSU headers this bank lists as required: ${required === "" ? "none" : required}`);

  const state = deps.randomState();
  const validUntil = timestampOf(
    new Date(deps.clock().getTime() + listed.maximumConsentValidity * 1000),
  );
  const { url } = await client.startAuth({
    aspsp,
    state,
    redirectUrl: settings.redirectUrl,
    validUntil,
  });
  deps.out(
    "Open this address and approve. The browser is then sent to a page that does not load; that is expected.",
  );
  deps.out(url);
  const pasted = await deps.readLine("Paste the whole address of that page: ");
  const session = await client.createSession(readRedirect(pasted, settings.redirectUrl, state));

  if (showIbans) {
    deps.out("The consent holds these ibans:");
    for (const item of session.accounts) {
      if (item.iban !== null) deps.out(`  ${JSON.stringify(item.iban)}`);
    }
  }

  const uids: Record<string, string> = {};
  const problems: string[] = [];
  for (const account of accounts) {
    const configured = config.accounts[account].iban;
    if (configured === undefined) throw new SyncError(`${account} has no iban`);
    const iban = plainIban(configured);
    const matching = session.accounts.filter(
      (item) => item.iban !== null && plainIban(item.iban) === iban,
    );
    if (matching.length === 0) problems.push(`${account}: the consent does not cover it`);
    else if (matching.length > 1) {
      problems.push(`${account}: the consent covers more than one account with its iban`);
    } else if (matching[0].uid === null) {
      problems.push(`${account}: the consent covers it but gives no way to fetch it`);
    } else uids[account] = matching[0].uid;
  }
  if (problems.length > 0) {
    // Counts tell a wrong iban in the configuration from a bank that names accounts otherwise.
    const withIban = session.accounts.filter((item) => item.iban !== null).length;
    problems.push(
      `The consent holds ${session.accounts.length} account(s), ${withIban} of them with an iban.`,
    );
    // The session was made before the accounts could be matched, and nothing records it. Left
    // open, every retry after ticking the wrong accounts would leave one more. A bank that
    // hands back a session already stored, for this consent or another of the bank, gave
    // nothing new, and closing it would end a consent the nightly sync still fetches through.
    if (previous?.session_id !== session.sessionId && !heldByOthers.has(session.sessionId)) {
      const refused = await closeSession(context, session.sessionId);
      problems.push(
        refused === null
          ? "The consent just given was closed again."
          : `The consent just given was not closed, and ends by itself on ${dateOf(session.validUntil)}: ${refused}.`,
      );
    }
    throw new SyncError(problems.join("\n"));
  }

  await writeState(settings.stateDir, ref, renewed(previous, session, uids));
  log("authorised", {
    bank,
    consent,
    accounts: accounts.length,
    ignored: session.accounts.length - accounts.length,
    until: dateOf(session.validUntil),
  });

  // Closed after the fetch, not before: that time is not spent waiting on an answer about
  // the old session, while the bank serves older history only to a user who just came.
  const closePrevious = async (): Promise<void> => {
    // An expired session has nothing left to close, and the same id is the same session.
    if (previous === null || previous.session_id === session.sessionId) return;
    if (heldByOthers.has(previous.session_id)) return;
    if (previous.valid_until <= timestampOf(deps.clock())) return;
    const refused = await closeSession(context, previous.session_id);
    if (refused === null) log("previous-closed", { bank, consent });
    else {
      deps.out(
        `The previous consent was not closed, and ends by itself on ${dateOf(previous.valid_until)}: ${refused}.`,
      );
    }
  };

  // At once, before returning: a bank may serve older history only while the user has
  // just authenticated, and that fetch may not be repeatable.
  let outcome: Awaited<ReturnType<typeof fetchAccounts>>;
  try {
    outcome = await fetchAccounts(
      context,
      ref,
      accounts.map((account) => [account, uids[account]] as const),
      {
        attended: true,
        // Decided from the state as it was found, before anything left in the inbox is merged:
        // a completed run from before the state was lost must not stand in for the history.
        backfill: new Set(
          accounts.filter((account) => previous?.accounts[account]?.last_success === undefined),
        ),
      },
    );
  } catch (error) {
    // An error nobody expected, which stops the command. The user has been to the bank and
    // must still learn that the consent is kept. Which accounts were finished before it is
    // not known here, so every one is named.
    deps.out(consentStored(ref, accounts));
    throw error;
  }
  await closePrevious();
  if (outcome.failed.length > 0) {
    deps.out(consentStored(ref, outcome.failed));
    return 1;
  }
  return outcome.newlyMissing > 0 ? 1 : 0;
};
