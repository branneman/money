# More than one consent per bank: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bank has any number of named consents, and each fetched account is fetched through the one consent the configuration names for it.

**Architecture:** The configuration gains `consents` on a bank and `consent` on an account (validated in `shared`). The sync's unit of authorisation changes from a bank to a `(bank, consent)` pair, its `ConsentRef`. State moves from `<bank>.json` to `<bank>.<consent>.json`, and `auth`, `sync` and `status` loop over consents. An old `<bank>.json` at a fetching bank is refused, with the rename that fixes it.

**Tech Stack:** TypeScript run by Node without a build step, `node:test`, npm workspaces.

**Spec:** [docs/specs/2026-12-05-consent-per-person.md](../specs/2026-12-05-consent-per-person.md)

## Global Constraints

- A consent is named in output as `<bank> <consent>`, and every hint reads `Run: auth <bank> <consent>`.
- State file: `$STATE_DIR/<bank>.<consent>.json`, with today's shape unchanged.
- Messages never contain a value from the file or from what was typed. They name keys only.
- Task 1 must be a commit of its own that changes nothing but accepting the fields, so it can be pushed alone (push 1). Tasks 2 onwards are push 3.
- Each commit passes the pre-commit hook (typecheck, lint, format, full suite). Never `--no-verify`.
- No bank is named and every IBAN uses check digits `00`.

## Review Focus

1. A closed bank's leftover `<bank>.json` must not fail `sync` or `status`. Pinned in Task 5.
2. A renamed old file that holds an entry for an account now set to the other consent: the entry is ignored, and the account is fetched once, through its own consent. Pinned in Task 5.
3. A joint account in both consents: the second consent's `auth` neither stores nor fetches it, and counts it in `ignored`. Pinned in Task 4.
4. A consent that is gone or expired stops only its own accounts, not the other consent's at the same bank. Pinned in Task 4.
5. An account whose `consent` names a consent listed only at another bank is refused. Pinned in Task 1.

---

### Task 1: The configuration accepts `consents` and `consent` (push 1)

**Files:**

- Modify: `shared/src/config/config.ts` (types `Config`, `Account`; `validateConfig`)
- Test: `shared/src/config/config.test.ts`

**Interfaces:**

- Produces: `Config["banks"][string]` is `{ aspsp: { name: string; country: string }; consents?: string[] }`, and `Account` gains `consent?: string`.

- [ ] **Step 1: Write the failing tests** in `config.test.ts`:
  - `a bank's consents and an account's consent are accepted`: a bank with `consents: ["alex", "sam"]` and accounts with `consent: "alex"` / `"sam"` validates ok.
  - `consents must be a non-empty list of keys, none twice`: `consents: []`, `["Alex"]`, `["alex", "alex"]` and `"alex"` each give one problem that begins with `banks.bnka: consents`.
  - `an account's consent must be one its bank lists`: `consent: "sam"` where the bank lists `["alex"]` gives `accounts.<key>: its consent is not one its bank lists`. So does a consent listed only at another bank, and any `consent` on a bank with no `consents`.
  - `a consent that is not a key is refused without being repeated`: `consent: "NL00 1234"` gives a problem that does not contain the value.
- [ ] **Step 2: Run** `npm test`. The new tests fail.
- [ ] **Step 3: Implement.**
  - Add `consents` to the bank's known fields and `consent` to the account's.
  - Validate `consents` when present: an array, not empty, each item matching `ACCOUNT_KEY`'s pattern, none twice.
  - Validate `consent` when present: a key, listed in its bank's `consents`.
  - Nothing is required yet.
- [ ] **Step 4: Run** `npm test`. Everything passes.
- [ ] **Step 5: Commit** `feat(shared): the configuration accepts consents on a bank and an account`.

### Task 2: Every fetched account names its consent

**Files:**

- Modify: `shared/src/config/config.ts` (export `isFetched`; require `consent`)
- Modify: `sync/src/commands/account.ts` (`fetchable` uses `isFetched`)
- Modify: `sync/testing/world.ts` (`worldConfig`)
- Modify: `fixtures/world.ts` (`CONFIG`); regenerate `fixtures/config.json` with `npm run fixtures`
- Modify: every inline test configuration that the new rule refuses (find them by running the suite), including `server/testing/world.ts` if it has fetched accounts
- Test: `shared/src/config/config.test.ts`

**Interfaces:**

- Produces: `export const isFetched = (account: Account): boolean`, true when `iban` is present, `closed !== true` and `fetch !== false`. Exported from `@money/shared`.
- Produces: `worldConfig()` gives `bnka` `consents: ["alex"]`, with `bnka-current` and `bnka-joint` set to `consent: "alex"`, and gives `bnkb` `consents: ["sam"]`, with `bnkb-current` set to `consent: "sam"`. The closed `bnka-old` gets no consent.

- [ ] **Step 1: Write failing tests:**
  - `a fetched account must name its consent`: an open account with an `iban` and no `consent` gives `accounts.<key>: a fetched account needs a consent`.
  - `an account that is not fetched needs no consent`: closed, `fetch: false` and import-only accounts without `consent` validate ok.
- [ ] **Step 2: Run** `npm test`. The two new tests fail.
- [ ] **Step 3: Implement** the requirement using `isFetched`. Switch `fetchable`'s filter to `isFetched`, with its behaviour unchanged. Update `worldConfig`, the fixture `CONFIG` (`consent: "mila"` on each fetched account, and `consents: ["mila"]` on each bank that has one) and each inline config the suite now refuses. Run `npm run fixtures`.
- [ ] **Step 4: Run** `npm test`. Everything passes, and the fixture-freshness test is green.
- [ ] **Step 5: Commit** `feat: every fetched account names the consent it is fetched through`.

### Task 3: Authorise, fetch and report per consent

The core change. Existing tests are edited mechanically to the new names and keep passing.

**Files:**

- Modify: `sync/src/consent.ts`, `sync/src/state.ts`, `sync/src/commands/account.ts`, `auth.ts`, `sync.ts`, `status.ts`, `sync/src/main.ts`
- Modify: `sync/testing/world.ts` (`openSession`, `state`)
- Modify tests: `sync/src/state.test.ts`, `sync/src/commands/{auth,sync,status,account,import}.test.ts`, `sync/src/convergence.test.ts`, `sync/src/leak.test.ts` and any other test that names a state file or a hint

**Interfaces:**

- Produces in `consent.ts`: `export type ConsentRef = { bank: string; consent: string }` and `export const consentName = (ref: ConsentRef): string`, which returns `` `${bank} ${consent}` ``.
- Produces in `state.ts`: `BankState` renamed to `ConsentState`, with the same shape. Also:
  - `readState(stateDir: string, ref: ConsentRef): Promise<ConsentState | null>`
  - `writeState(stateDir: string, ref: ConsentRef, state: ConsentState): Promise<void>`
  - The file is `<bank>.<consent>.json`.
  - A refusal reads `the stored state of <bank> <consent> is not what the sync wrote. Remove it and run: auth <bank> <consent>`.
  - `renewed` and `withSuccess` are unchanged apart from the type.
- Produces in `account.ts`:
  - `export type FetchGroup = ConsentRef & { accounts: string[] }`
  - `fetchable(config: Config): FetchGroup[]`: grouped by `(bank, account.consent)`, sorted by bank key then consent key, with the accounts in configuration order. A listed consent with no fetched account is absent.
  - `fetchAccounts(context, ref: ConsentRef, accounts, options)`. `drainInbox` and `fetchAccount` take `ConsentRef | null` and `ConsentRef` in place of `bank`.
- Produces in `auth.ts`: `runAuth(context: Context, bank: string, consent: string, showIbans?: boolean): Promise<number>`.
- Produces in `world.ts`: `openSession(bank: string, consent: string)` maps the uids of the fetched accounts that name `consent`. `state(bank: string, consent: string)`.

- [ ] **Step 1: Edit the existing tests to the new names.**
  - `run("auth", "bnka")` becomes `run("auth", "bnka", "alex")`, and `run("auth", "bnkb")` becomes `run("auth", "bnkb", "sam")`.
  - `openSession("bnka")` becomes `openSession("bnka", "alex")`, and `bnkb` likewise with `"sam"`.
  - `state("bnka")` becomes `state("bnka", "alex")`, and `bnkb` likewise.
  - `"bnka.json"` becomes `"bnka.alex.json"`, and `"bnkb.json"` becomes `"bnkb.sam.json"`.
  - `auth bnka` becomes `auth bnka alex`, and `auth bnkb` becomes `auth bnkb sam`.
  - The `bnka:`/`bnkb:` prefixes of consent-level lines become `bnka alex:`/`bnkb sam:`. These are the lines about no stored consent, expired, gone and unusable state, the status lines, `failed:` entries that named a bank, and `consent-expiring`/`authorised`/`previous-closed` log fields, which gain `consent=<key>` after `bank=<key>`.
- [ ] **Step 2: Run** `npm test`. The edited tests fail.
- [ ] **Step 3: Implement** the interfaces above.
  - `main.ts` accepts `auth <bank> <consent> [--show-ibans]`. The usage line becomes `auth <bank> <consent> [--show-ibans]`. `auth <bank>` alone is handled in Task 6; until then it gets the usage line.
  - `runAuth` refuses an unknown consent of a known bank with `that consent is not in the configuration for <bank>`. A consent with no fetched account gets `<bank> <consent> has no open account with an iban, so there is nothing to authorise`.
  - `runAuth` checks coverage only for its group's accounts. `ignored` is the session's account count minus the group's.
  - `sync` and `status` loop over `fetchable(config)` per group, with `consentName(ref)` wherever a bank key was printed or put in `failed:`.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck` and `npm run lint`. Everything passes.
- [ ] **Step 5: Commit** `feat(sync): authorise, fetch and report per consent`.

### Task 4: Two consents at one bank

**Files:**

- Modify: `sync/testing/world.ts`: add `twoConsentConfig(): Config`, which is `worldConfig()` plus a `bnka-sam` account (IBAN `NL00BNKA0000000004`, `consent: "sam"`), with `bnka` listing `consents: ["alex", "sam"]`. Add a `twoConsentAspsps()` whose Example Bank also holds `NL00BNKA0000000004`.
- Test: `sync/src/commands/auth.test.ts`, `sync.test.ts`, `status.test.ts`, `sync/src/convergence.test.ts`

- [ ] **Step 1: Write the tests.** In each, the user approves only the accounts their consent covers, using `world.paste = (url) => world.bank.approve(url, { only: [...] })`. Alex approves current and joint; Sam approves joint and `bnka-sam`.
  - **auth** `a consent covering a joint account set to the other consent stores only its own accounts`: Sam's `auth bnka sam` exits 0. `state("bnka", "sam")` has only `bnka-sam`, the log says `ignored=1`, and only one transactions request is made.
  - **auth** `a second consent at a bank leaves the first one's session alone`: run alex, then sam. `bnka.alex.json` is byte for byte unchanged, and no `DELETE` is sent.
  - **sync** `consents at one bank fail separately`: both are authorised, then Alex's consent expires. Do this by authorising Alex at t0 with the clock moved 181 days later, after re-authorising Sam at t0+100d. `sync` exits 1. `failed:` names `bnka alex` and fetches `bnka-sam`. The joint account and `bnka-current` are swept, not fetched.
  - **sync** `a consent that is gone stops only its own accounts`: with `failRequest` giving `REVOKED_SESSION` on Alex's first transactions request, `bnka-sam` is still fetched. If `failRequest` cannot return an API error code, use `bank.revoke` on a single-session variant and note it.
  - **sync** `a joint account is fetched once`: after both auths, one `sync` makes exactly one transactions request per fetched account (3 at bnka, 1 at bnkb).
  - **status** `status reports each consent of a bank on its own`: lines `bnka alex: the consent lasts until …` and `bnka sam: …`, each followed by its own accounts. It exits 1 when only one is inside the warning window.
  - **convergence:** extend the existing property test, or add one, to run over `twoConsentConfig`. The joint account converges, and per run there is no duplicate fetch of an account.
- [ ] **Step 2: Run** `npm test`. Fix the implementation where a test fails. These pin behaviour that Task 3 should already give.
- [ ] **Step 3: Commit** `test(sync): two consents at one bank`.

### Task 5: State from before this change

**Files:**

- Modify: `sync/src/state.ts`, `auth.ts`, `sync.ts`, `status.ts`
- Test: `sync/src/state.test.ts`, `auth.test.ts`, `sync.test.ts`, `status.test.ts`

**Interfaces:**

- Produces in `state.ts`:
  - `hasOldState(stateDir: string, bank: string): Promise<boolean>`: true when `<bank>.json` exists, false on `ENOENT`, and it throws on any other error.
  - `oldStateMessage(bank: string): string`, which gives exactly: `<bank>: state from before consents were per person is stored for this bank. Rename <bank>.json to <bank>.<consent>.json, for the consent it was given under, and run auth for the bank's other consents.`

- [ ] **Step 1: Write failing tests:**
  - **auth** `old state stops auth before the user is sent to the bank`: write `bnka.json`, then run `auth bnka alex`. It exits 1, prints the message, and the bank saw no request.
  - **sync** `old state fails every consent of its bank, which are swept, and the other bank is synced`: the message is printed once, `failed:` names `bnka alex`, and `bnkb sam` is fetched.
  - **status** `old state fails status`: the message is printed and the command exits 1.
  - **sync/status** `a leftover file of a bank with nothing to fetch is ignored`: a config where every `bnkb` account is closed and `bnkb` has no `consents`, plus `bnkb.json` in the state dir. `sync` and `status` exit as they would without the file, and the file is untouched.
  - **sync** `a renamed old file is a valid state, and its consent is renewed by a dated window`: run `openSession("bnka", "alex")`, then rename `bnka.alex.json` to `bnka.json` to simulate the pre-change file. A sync now fails. Rename it back to `bnka.alex.json`. The next `sync` asks for `strategy` default (dated), not `longest`.
  - **sync** `an entry for an account set to another consent is ignored`: put a `bnka-sam` entry into Alex's state file under `twoConsentConfig`. Sync fetches `bnka-sam` only through Sam's uid, and only once.
- [ ] **Step 2: Run** `npm test`. They fail.
- [ ] **Step 3: Implement.**
  - The check covers only banks that appear in `fetchable(config)`.
  - `auth` checks before reading its own state.
  - `sync` checks each bank once, before its groups: if it fails, every group of that bank fails with `consentName` in `failed:`, the message is printed once, and nothing is started.
  - `status` does the same and exits 1.
- [ ] **Step 4: Run** `npm test`. Everything passes.
- [ ] **Step 5: Commit** `feat(sync): state from before consents per person is refused with the rename that fixes it`.

### Task 6: `auth <bank>` without a consent

**Files:**

- Modify: `sync/src/main.ts`, `sync/src/commands/auth.ts`
- Test: `sync/src/commands/auth.test.ts`

**Interfaces:**

- Produces in `auth.ts`: `missingConsent(config: Config, bank: string): SyncError`. An unknown bank gives `that bank is not in the configuration`. A bank with `consents` gives `auth needs a consent: auth <bank> <consent>, where <consent> is one of: <keys joined by ", ">`. A bank without gives `<bank> has no consents configured, so there is nothing to authorise`.

- [ ] **Step 1: Write failing tests:**
  - `auth with a bank and no consent lists the consents and asks nothing`: under `twoConsentConfig`, `run("auth", "bnka")` exits 1, prints `alex, sam`, makes no request, and leaves no lock behind. The same holds for `run("auth", "bnka", "--show-ibans")`.
  - `auth with an unknown bank and no consent is refused without repeating it`.
- [ ] **Step 2: Run** `npm test`. They fail.
- [ ] **Step 3: Implement.** In `main`, after `loadStartup` and before `takeLock`, `auth` with one argument, or with `--show-ibans` as its second, throws `missingConsent(...)`.
- [ ] **Step 4: Run** `npm test`. Everything passes.
- [ ] **Step 5: Commit** `feat(sync): auth without a consent lists the bank's consents`.

### Task 7: The durable docs

**Files:**

- Modify: `docs/sync.md`:
  - the diagram and commands table
  - Configuration: the example with `consents`/`consent` and a joint account, plus `consents` and `consent` bullets that copy the spec's rules
  - Authorising: the command, coverage of its own accounts, "previous" meaning this consent's
  - Backfill and the "not fetched in full" hint
  - the nightly run (consents fail separately)
  - State: the file name, plus a section on old state and the rename
  - `status`
- Modify: `docs/sandbox.md` (the commands become `auth sbxa <consent>`, and the config example gains `consents`/`consent`), `docs/infra.md` (lines 68 and 132: per consent), `README.md` (the command list and the `auth` line), `CLAUDE.md` (the `auth <bank>` command line becomes `auth <bank> <consent>`)
- Modify: `docs/architecture.md`, only if it says one consent per bank
- Modify: `docs/specs/2026-12-05-consent-per-person.md`: a closing section, "What moved while building", listing any departure from the spec

- [ ] **Step 1:** Run `grep -rn "auth <bank>\|per bank\|<bank>.json\|auth bnk\|auth sbx" docs README.md CLAUDE.md`. Every hit outside `docs/specs` and `docs/plans` is updated.
- [ ] **Step 2: Run** `npm run format:check` and `npm test`.
- [ ] **Step 3: Commit** `docs: more than one consent per bank`.

## Landing (not a task; the user confirms each push)

1. Ff-merge `main` to Task 1's commit only, run the full suite on `main`, push, and watch the run. The user then edits the production configuration.
2. Ff-merge the rest, run the full suite on `main`, push, and watch the run. The user renames the state file and runs the second consent's `auth`.
