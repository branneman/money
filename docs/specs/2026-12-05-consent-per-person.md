# Spec: more than one consent per bank

Not a slice of the build order in [architecture.md](../architecture.md): a change to how the sync authorises, found once a second person's accounts had to be fetched at one bank. Written 2026-12-05. Once it has shipped this file is history and is not kept up to date.

## Goal

A bank can have more than one consent, one for each person who logs in there, and the nightly sync fetches every configured account through the consent that is set for it, without anyone present.

The case that forces it: two people bank at one bank. Each has a private account there, and they share a joint account. A consent is given by one person and covers only the accounts that person can see. Neither consent covers all three accounts, so it takes two consents, and both of them cover the joint account.

## Why now

Today a bank has exactly one session (`$STATE_DIR/<bank>.json`). `auth <bank>` requires that one consent to cover every fetched account of the bank. So for the bank above, `auth` refuses whichever person runs it, because the other person's private account is not in their consent. If only one person's accounts were configured, the second person's `auth` would replace the first person's session and close it. Two banks where each person has only one account work today, but only because each of those banks happens to need just one consent.

## Goals, non-goals, anti-goals

- **Goal:** any number of consents per bank, each authorised, renewed, expired and reported on its own.
- **Goal:** one bank works the same way whether it has one consent or several. A bank with one consent names it like any other bank does.
- **Non-goal:** fetching an account through whichever consent is still valid. Each account is fetched through one consent, set in the configuration (see Approaches).
- **Non-goal:** linking consents to the app's `people`. The sync ignores `people` today and keeps doing so.
- **Anti-goal:** an account fetched twice in one run, through two consents. The store assumes one writer per account and source.
- **Anti-goal:** a production rollout in which the app or the nightly job refuses its configuration even for a moment.

## Approaches

1. **Fixed, chosen.** The configuration says which consent fetches each account. A joint account that two consents cover is fetched through the one named, and the other consent ignores it. This is simple and predictable, and the record of an account's first full fetch stays with one consent. The cost is that when that consent lapses, the joint account stops syncing too. That failure is loud, because `status` exits non-zero from `CONSENT_WARN_DAYS` before expiry.
2. **Whichever is valid.** The sync fetches an account through any live consent that covers it. One person letting a consent lapse would not stop the joint account. That needs per-account state kept apart from any consent, and a rule for choosing between two live consents. Not chosen: the fixed version matches how renewals are done, and a lapse is already an alert.
3. **One consent per person, without a configured mapping.** `auth` records whatever accounts the consent covers. Dropped: a joint account would be covered by two consents, so the sync would still need a rule to pick one, and the configuration could not show which consent fetches what.

## Configuration

```json
{
  "banks": {
    "bnka": { "aspsp": { "name": "Example Bank", "country": "NL" }, "consents": ["alex", "sam"] }
  },
  "accounts": {
    "bnka-alex": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000001",
      "consent": "alex",
      "owners": ["alex"]
    },
    "bnka-joint": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000002",
      "consent": "alex",
      "owners": ["alex", "sam"]
    },
    "bnka-sam": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000004",
      "consent": "sam",
      "owners": ["sam"]
    }
  }
}
```

- **`consents`**, on a bank: a list of consent keys, each matching `[a-z0-9-]+`, none of them twice, and the list not empty when present. A consent key belongs to its bank: `bnka`'s `alex` and `bnkb`'s `alex` are two consents.
- **`consent`**, on an account: the key of one of its bank's consents. It is **required on every fetched account**, meaning open, with an `iban`, and not `fetch: false`. An account that is not fetched may have it and is then held to the same check. That way a closed account keeps its history, and reopening one does not need a field added back.
- So a bank that has a fetched account must have `consents`, and the validator says so for each such account. A bank whose accounts are all closed or import-only needs no `consents`.
- **A listed consent that fetches no account** is not an error. `auth`, `sync` and `status` pass over it, as they pass over a bank with nothing to fetch today. `auth` on it says there is nothing to authorise. (Our call: closing an account should not force an edit to the bank's entry.)
- **Consent keys and the app.** Consent keys are not `people` keys, though in practice the same short names are used. They appear in output exactly as account keys do, so the logging rule (counts, dates and keys) holds unchanged.
- The rules for unknown fields, keys and messages are those of [sync.md](../sync.md): an unknown field is still refused, and a message names keys and never values.

## Commands

A consent is named in output as `<bank> <consent>`, the same way it is typed on the command line (our call).

### `auth <bank> <consent> [--show-ibans]`

- Both arguments are required, including for a bank with one consent. An unknown bank or consent gets the existing refusal, which never repeats what was typed. `auth <bank>` without a consent is a usage error: it lists the bank's consents, which are configured keys, and exits 1 with no lock taken and no request made (our call; no prompt).
- **Coverage is checked only for the consent's own accounts**, the fetched accounts that name it. Each must be in the session exactly once, with a `uid`, as today. An account in the session that belongs to the bank's other consent is ignored, as an unconfigured account is today. The `authorised` log line's `ignored` count includes it.
- **"Previous session" means this consent's previous session.** That is what is closed after the fetch, what is not closed on a refused match when it is the one handed back, and what `renewed` carries `last_success` and `missing` over from.
- The backfill, the read-ahead before the bank visit, the lock, the order of fetch and close, and every message of [sync.md](../sync.md) stay as they are. The only change is that every `Run: auth <bank>` hint becomes `Run: auth <bank> <consent>`.

### `sync`

- Runs through each consent of each bank that has a fetched account, in key order, and fetches that consent's accounts through its stored session.
- **Consents fail separately**, as banks do now. A consent that has expired, has no state, has state the sync cannot use, or has an error saying the consent is gone stops only its own accounts. `failed:` names it as `<bank> <consent>`, where today it names the bank.
- The sweep is unchanged. The accounts of a consent whose fetch never began are swept, as the accounts of a failed bank are today.
- `consent-expiring` is logged per consent, with both keys.

### `status`

- One block per consent: `<bank> <consent>: the consent lasts until …`, then that consent's accounts. It exits non-zero under the same conditions as now, judged per consent.

### `banks`, `import`

Unchanged.

## State

- One file per consent: `$STATE_DIR/<bank>.<consent>.json`. Neither key can contain a dot, so the name is never ambiguous. Its shape is today's `BankState`, unchanged: `session_id`, `valid_until` and `accounts`.
- An account's `last_success` and `missing` live in the file of the consent that fetches it. If an account is moved to another consent in the configuration, the new consent's next `auth` finds no success for it and fetches its whole history. That is correct: the user is present, and nothing is lost by asking again. An entry for the account left in the old consent's file is ignored by `sync`, and dropped at that consent's next renewal, as `renewed` already does.
- `sync` ignores an entry in a consent's file for an account that does not name that consent.

### A state file from before this change

`$STATE_DIR/<bank>.json` for a bank that has a fetched account is what this version calls **old state**. `auth`, `sync` and `status` each refuse that bank on finding it, with a line that names the file by its keys and gives the fix:

```text
bnka: state from before consents were per person is stored for this bank. Rename bnka.json to bnka.<consent>.json, for the consent it was given under, and run auth for the bank's other consents.
```

- `sync` and `status` treat this as a failure of every consent of that bank, so they exit non-zero and the bank's accounts are swept. `auth` refuses before the bank visit, like any other state it cannot use.
- The rename is the supported migration, not a delete. The old file is the session of the person who last ran `auth`, with that person's account `uid`s and `last_success`. Under its new name it is a valid state file for their consent, so their consent keeps working with no new bank visit, and the full-history fetch is not repeated.
- If the renamed file holds an entry for an account now set to the other consent, `sync` ignores it, as above. If an account set to this consent has no entry, `sync` fails it with the existing `the stored consent does not cover it. Run: auth <bank> <consent>`.
- The check is permanent (our call). It costs one `stat` per fetching bank, and it means a stale session can never sit unnoticed beside the consent files it would be mistaken for.
- **A bank with nothing to fetch is not checked** (our call). Its accounts are all closed, import-only or `fetch: false`, it needs no `consents`, so there is nothing to rename its file to. Nothing reads its state today, and nothing will. Its `<bank>.json` is left alone and may be removed by hand whenever convenient. Checking it would fail the nightly run from push 3 onwards over a file nothing uses.

## Rolling it out to production

The server and the sync both use `validateConfig`, which refuses unknown fields. An image that requires `consents` cannot start with the old configuration, and today's image cannot start with the new one. Pushes to `main` redeploy within a minute, so a single change would leave either the app or the nightly job refusing its configuration until the file was edited. So the change ships in **two pushes**:

1. **Accept.** The validator accepts `consents` and `consent` and checks them when present, but nothing requires them yet and nothing reads them. It deploys with the configuration as it is.
2. **The user edits the production configuration:** adds `consents` to the bank and `consent` to each fetched account, and adds the second person's private account if it is not configured yet. Because the first push is live, this file is valid for both the app and the sync.
3. **Require and use.** The rest of this spec: the requirement, the commands and the state.
4. **The user, on the host:** renames `<bank>.json` to `<bank>.<consent>.json` for the consent it was given under. Before the next nightly run, the user runs `auth <bank> <other consent>` with the other person present to approve. Until both steps are done, that night's `sync` fails loudly for the bank, as above, and nothing is lost. A state file left by a bank that no longer fetches anything is not part of this step; see "A state file from before this change".

Two things outside this repository, for the user:

- **The Control Panel.** In production mode the Enable Banking application only reaches accounts linked to it. The second person's private account must be linked before their `auth`, or the consent will not cover it.
- **The infra repo's runbook** for `auth` gains the consent argument.

## What gets built

| Part                             | Does                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `shared/src/config/config.ts`    | `consents` on a bank, `consent` on an account, validated. Required on fetched accounts in push 3.               |
| `sync/src/state.ts`              | State read and written per `(bank, consent)`; detection of old state.                                           |
| `sync/src/commands/account.ts`   | `fetchable` groups by consent, not by bank; the fetch reads and writes its consent's state.                     |
| `sync/src/commands/auth.ts`      | Takes the consent; checks coverage of that consent's accounts only.                                             |
| `sync/src/commands/sync.ts`      | Loops over consents; consents fail separately.                                                                  |
| `sync/src/commands/status.ts`    | Reports per consent.                                                                                            |
| `sync/src/main.ts` (usage, args) | `auth <bank> <consent>`.                                                                                        |
| `fixtures/world.ts`              | Fetched fixture accounts name a consent, and their banks list it; `npm run fixtures` regenerates `config.json`. |
| Tests                            | See below.                                                                                                      |
| Docs                             | [sync.md](../sync.md), [sandbox.md](../sandbox.md), [infra.md](../infra.md), README, CLAUDE.md commands.        |

## Tests

- **Validator:** `consents` shape (keys, duplicates, empty list); `consent` naming an unlisted consent; a fetched account without `consent`; an unfetched account with a valid or invalid `consent`; messages name keys only.
- **`auth`:** a consent covering only its own accounts plus a joint account set to the other consent succeeds and stores only its own `uid`s. A second consent's `auth` at the same bank leaves the first consent's file and session untouched, and closes nothing of it. A missing consent argument. Old state refuses before the bank visit.
- **`sync`:** two consents at one bank, one expired, so only the expired consent's accounts fail and are swept, and the other's are fetched. The joint account is fetched once. Old state fails the bank's consents and sweeps its accounts.
- **`status`:** per-consent lines and exit code; old state.
- **Old state at a bank with nothing to fetch:** `sync`, `status` and `auth` of other banks are unaffected by its `<bank>.json`.
- **Convergence (tier 2):** the fake bank serves two consents at one bank that overlap on a joint account. The property tests still hold, and nothing is fetched twice in a run.
- **Rename migration:** an old `<bank>.json` from the fixtures of the current tests, renamed to `<bank>.<consent>.json`, is read as valid state, and the next `sync` fetches with a dated window, with no backfill.

## Left to the builder

- Exact wording of new messages, within the rules of [sync.md](../sync.md).
- How `fetchable`'s return type is shaped, for example a list of `{ bank, consent, accounts }`.
- Whether push 1 and push 3 are separate branches or one branch landed in two fast-forwards. Either way the suite runs on `main` before each push, and the run is watched.
- Where the old-state check lives, as long as `auth`, `sync` and `status` all hit it before they read the consent's own state.

## What moved while building

Written when the slice was built. The durable description is [sync.md](../sync.md).

- **Messages.** A consent is named `<bank> <consent>` everywhere, as planned. `Enable Banking lists no bank under the configured name and country` stays prefixed by the bank alone, since it is about the bank's listing, not a consent. Log lines `authorised`, `previous-closed` and `consent-expiring` gain `consent=<key>` after `bank=<key>`.
- **Validation messages** for the two fields never repeat a consent key, like every other message of the validator: `consents must name at least one consent`, `consents may hold only keys of a-z, 0-9 and -`, `consents names a consent twice`, `consent must be a key of a-z, 0-9 and -`, `its consent is not one its bank lists`, `a fetched account needs a consent`.
- **`isFetched`** moved into `shared`, so the validator's requirement and the sync's choice of accounts are one rule.
- **The convergence property test** was not extended to two consents. Its invariants are per account, and grouping does not touch them; the two-consent tests in `sync/src/commands/consents.test.ts` cover what grouping can break: one fetch of a joint account per night, and consents failing separately.
- **A session another consent stores is never closed.** Found in review, not in the spec: a bank that still has one person logged in may hand that person's session to the other person's `auth`. A refused `auth` closed it, and a renewal could close it as "the previous session", which ended the first person's consent. `auth` now reads the session ids of the bank's other consents before the bank visit and closes none of them.
- **Push 1** is the commit `feat(shared): the configuration accepts consents on a bank and an account`, with the spec and plan before it. Everything after it is push 3.
