# Categorising Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build slice 5c: the household categorises its history and keeps up with it, through an inbox, a transaction table, three rulesets and one category list, stored by the server as small versioned JSON documents and computed in the browser.

**Architecture:** Everything that decides a category is a pure function in `shared` (`shared/src/categories/`), run by the browser now and by the server in 5d: text cleanup, matching, the category of a transaction and why, the preview, the suggestion, and the validators. The server gains a store for three kinds of document in `APP_DATA_DIR`, one read route (`GET /api/data`, gzipped) and three write routes, all cut by owner set. The client loads everything once, keeps it in memory, and holds its logic in pure `.ts` modules tested in Node; its `.tsx` screens are thin views over them, as in 5b.

**Tech Stack:** Node 24, TypeScript (erasable syntax only), React 19, esbuild, `node:test`, `node:zlib`. **No new dependency anywhere.**

**Spec:** `docs/specs/2026-12-02-categorising.md`. Read it whole before Task 1; the plan argues from it and doesn't repeat its reasoning. The screens' black-and-white sketches are described in its "Screens" section.

## Global Constraints

- **No new dependency**, runtime or development, in any workspace. The router, the table, the sheets and the store are our own.
- **Category groups, in this order:** `fixed-costs`, `day-to-day`, `irregular`, `not-spending`, `income`.
- **The sentinel for "no category"** in `takes_from` is the string `"uncategorised"`.
- **Rule conditions, and no others:** `accounts`, `direction`, `counterparty_name`, `counterparty_accounts`, `description`, `amount_min`, `amount_max`, `date_from`, `date_to`, `counterparty_contains`, `description_contains`, `takes_from`. `counterparty_name` and `description` are regular expressions with the flag `"i"` and no other; `amount_min` and `amount_max` compare the absolute amount in the smallest unit; dates are inclusive and compared as `YYYY-MM-DD` strings.
- **Limits:** a pattern or phrase at most 500 characters; a ruleset at most 2,000 rules; request bodies on the three writes at most 512 KiB (`524288` bytes), every other route 4 KiB.
- **Owner set key:** person keys sorted and joined by `+`, matching `^[a-z][a-z0-9-]*(\+[a-z][a-z0-9-]*)*$`.
- **Files in `APP_DATA_DIR`:** `categories.json`, `rules/<set>.json`, `overrides/<set>.json`. A missing file is an empty document at version 0. The server never creates `APP_DATA_DIR`; it may create `rules/` and `overrides/` inside it.
- **Nothing reaches the device's storage** but `money.theme` and `money.lens`. No service worker.
- **Logs never hold** a set key, a person key, or anything from a document: `document kind=<categories|rules|overrides> outcome=<saved|stale|invalid> version=<n>`, and `document kind=<…> unreadable` for a file that fails its shape.
- **Dates are strings.** No transaction date, filter date or month is ever put through `Date`; months are `date.slice(0, 7)`, years `date.slice(0, 4)`.
- **Every word the app shows** lives in `client/src/copy.ts`.
- **The frontend principles of [app.md](../app.md)** hold for every new component: phone first, rem/em, touch targets 44 px aiming for 48, no `style` prop, no inline script or style, focus to the new page's `<h1>` on a change of screen.
- **Tests run through `npm test`.** Every new test is seen to fail before the code that passes it. The pre-commit hook runs everything; never `--no-verify`.
- **Commits are conventional,** scoped `shared`, `server`, `client`, `fixtures` or none.
- **Nothing names a bank.** Examples use the fixtures' invented accounts and counterparties.

## Rulings made while planning

- **Ids:** `c-` or `r-` followed by 8 to 16 characters of `[a-z0-9]`, made in the browser from `crypto.getRandomValues`; the server checks the pattern and uniqueness only.
- **Text cleanup:** `text.normalize("NFKC").toLowerCase()`, digits removed, every run of characters that is not `\p{L}` made one space, trimmed. Whole words: the cleaned phrase, padded with a space on each side, is a substring of the cleaned text padded the same way.
- **Evaluating `takes_from`:** first match wins, scanning forward. Reaching a matching rule with `takes_from`, the category the rules after it would give is computed by the same scan from the next rule, and the rule holds only if that result is in the list. No precomputation.
- **A deleted category** makes a rule that names it, or an override to it, count as absent: the scan goes on, the override is not applied.
- **Removing a category is refused at save:** a categories document must keep every id the stored one had. Deletion is the `deleted` mark.
- **`at` and `by`** on an override are set by the server: its clock in whole seconds (`YYYY-MM-DDTHH:MM:SSZ`), and the logged-in person's key.
- **Document caching on the server:** each file read through one cached `Live`-style reader per path, so a bad file is one log line per change of its identity, as the configuration's is.
- **Writes** go through one promise chain in the store, so two saves never interleave.
- **`GET /api/data`** is gzipped with `zlib.gzip` (promisified) whenever `Accept-Encoding` names `gzip`, and sent with `Content-Encoding: gzip` and `Vary: Accept-Encoding`.
- **Stale overrides:** an entry of the client's change is dropped as a conflict when the current document's entry for that transaction differs from the one in the version the client based its change on; the rest is sent again against the current version, once.

## Review Focus

1. **A counterparty that cleans up to nothing** ("12345", "-", "B.V."): no key, no suggestion, only "just this one" in the inbox, and no phrase saved that matches everything. Test in Task 2 and Task 14.
2. **"All that match" across thousands of rows**: a change over 512 KiB is refused in the browser with a message, never sent to earn a 413. Test in Task 11.
3. **The configuration changes while someone has the app open**: a save to a set they are no longer in answers 404, and the screen says the lens is gone and asks to reload, rather than looking like a failure to save. Test in Task 10.
4. **An accented name in another Unicode form** ("Café" typed, "Café" in the bank's data): the phrase still matches. Test in Task 2.
5. **Dates near midnight and month ends**: a filter on July holds 1 and 31 July and nothing else, whatever the browser's time zone. Test in Task 12.

---

### Task 1: The documents and the owner sets

**Files:**

- Create: `shared/src/categories/documents.ts`, `shared/src/categories/owner-sets.ts`
- Test: `shared/src/categories/owner-sets.test.ts`
- Modify: `shared/src/index.ts` (export both)

**Interfaces:**

- Produces, in `documents.ts`:
  - `GROUPS = ["fixed-costs", "day-to-day", "irregular", "not-spending", "income"] as const`; `type Group = (typeof GROUPS)[number]`
  - `UNCATEGORISED = "uncategorised"`; `CATEGORY_ID = /^c-[a-z0-9]{8,16}$/`; `RULE_ID = /^r-[a-z0-9]{8,16}$/`
  - `type Category = { id: string; name: string; description: string; group: Group; deleted?: true; merged_into?: string }`
  - `type CategoriesDocument = { version: number; categories: Category[] }`
  - `type Match = { accounts?: string[]; direction?: "in" | "out"; counterparty_name?: string; counterparty_accounts?: string[]; description?: string; amount_min?: number; amount_max?: number; date_from?: string; date_to?: string; counterparty_contains?: string[]; description_contains?: string[]; takes_from?: string[] }`
  - `type Rule = { id: string; name?: string; category: string; match: Match }`; `type RulesDocument = { version: number; rules: Rule[] }`
  - `type TransactionRef = { account: string; source: Source; id: string }`
  - `type Override = { transaction: TransactionRef; category: string; by: string; at: string }`; `type OverridesDocument = { version: number; overrides: Override[] }`
  - `EMPTY_CATEGORIES`, `EMPTY_RULES`, `EMPTY_OVERRIDES`: version 0, empty lists.
- Produces, in `owner-sets.ts`:
  - `OWNER_SET_KEY = /^[a-z][a-z0-9-]*(\+[a-z][a-z0-9-]*)*$/`
  - `ownerSetKey(owners: readonly string[]): string`
  - `type OwnerSet = { key: string; members: string[]; accounts: string[] }`
  - `ownerSetsOf(config: Config): OwnerSet[]`: every set with at least one account, accounts sorted, sets sorted by key
  - `setsOfPerson(config: Config, person: string): OwnerSet[]`

- [ ] **Step 1: Write the failing tests** in `owner-sets.test.ts`: `ownerSetKey(["tom", "mila"])` is `"mila+tom"`; `ownerSetKey(["mila"])` is `"mila"`; over a config with `a` owned by `["mila"]`, `b` and `c` by `["tom","mila"]`, `ownerSetsOf` is `[{ key: "mila", members: ["mila"], accounts: ["a"] }, { key: "mila+tom", members: ["mila","tom"], accounts: ["b","c"] }]`; `setsOfPerson(config, "tom")` holds only `mila+tom`; an account with no `owners` belongs to no set; every key `ownerSetsOf` makes matches `OWNER_SET_KEY`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL, the module does not exist.
- [ ] **Step 3: Implement** both files and export them from `shared/src/index.ts`. `documents.ts` imports `Source` from `../archive/record.ts`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): the categorising documents and owner sets`.

### Task 2: Cleaning up text

**Files:**

- Create: `shared/src/categories/text.ts`
- Test: `shared/src/categories/text.test.ts`
- Modify: `shared/src/index.ts`

**Interfaces:**

- Consumes: `Transaction` from `shared/src/archive/normalise.ts`.
- Produces: `cleanText(text: string): string`; `phraseMatches(phrase: string, text: string): boolean` (cleans both); `counterpartyKey(transaction: Transaction): string | null` (null when the name is null or cleans to `""`).

- [ ] **Step 1: Write the failing tests:**
  - `cleanText("Shop 1411 Utrecht") === "shop utrecht"` and `cleanText("SHOP-8563, Utrecht") === "shop utrecht"`;
  - `phraseMatches("shop", "Coffee Shop Central")` is true, `phraseMatches("hop", "Coffee Shop Central")` false;
  - `phraseMatches("café", "CAFÉ DE HOEK")` is true (Review Focus 4);
  - `counterpartyKey` of a transaction named `"12345"`, `"-"` or `null` is `null` (Review Focus 1);
  - for every counterparty in `fixtures/counterparties.ts`, a transaction with that name has a key, and `phraseMatches(key, name)` is true.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** as the ruling says.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): cleaning up text for phrases and counterparty keys`.

### Task 3: The category of a transaction

**Files:**

- Create: `shared/src/categories/categorise.ts`
- Test: `shared/src/categories/categorise.test.ts`
- Modify: `shared/src/index.ts`

**Interfaces:**

- Consumes: Task 1's types, Task 2's `phraseMatches`, `identityOf` from `archive/record.ts`.
- Produces:
  - `resolveCategory(id: string, categories: readonly Category[]): string | null`: follows `merged_into` once; `null` when the result is deleted or unknown.
  - `ruleMatches(rule: Rule, transaction: Transaction): boolean`: every condition but `takes_from`.
  - `type Why = { kind: "hand"; by: string; at: string } | { kind: "rule"; ruleId: string; index: number } | { kind: "none" }`
  - `type Categorised = { category: string | null; why: Why }` (category resolved, `null` is uncategorised)
  - `categoriseOne(transaction: Transaction, rules: readonly Rule[], overrides: ReadonlyMap<string, Override>, categories: readonly Category[]): Categorised`
  - `categoriseAll(transactions: readonly Transaction[], rules: readonly Rule[], overrides: readonly Override[], categories: readonly Category[]): Map<string, Categorised>`, keyed by `identityOf`.

- [ ] **Step 1: Write the failing tests**, one per line:
  - an override wins over a matching rule, and `why` is `hand` with its `by` and `at`;
  - the first matching rule wins, `why.index` is its position;
  - nothing matches: `{ category: null, why: { kind: "none" } }`;
  - each condition, alone, in and out: `accounts`, `direction` (`out` is `amount < 0`), `counterparty_name` (regex, ignoring case), `counterparty_accounts`, `description`, `amount_min`/`amount_max` on the absolute amount, `date_from`/`date_to` inclusive, `counterparty_contains`, `description_contains`; an empty `match` matches everything;
  - a `_contains` or regex condition on a `null` counterparty name does not match and does not throw;
  - a rule naming a merged category gives its target; a rule naming a deleted one is skipped and the next rule wins; an override to a deleted one is ignored;
  - `takes_from`: a dated rule with `takes_from: [groceries, "uncategorised"]` above a groceries rule and a salary rule takes the groceries and the uncategorised of those days and leaves the salary; two such rules in a row (a chain) each see what the rules after them give.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Regular expressions are compiled once per rule per `categoriseAll` call, with flag `"i"`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): the category of a transaction, and why`.

### Task 4: The preview and the suggestion

**Files:**

- Create: `shared/src/categories/preview.ts`, `shared/src/categories/suggest.ts`
- Test: `shared/src/categories/preview.test.ts`, `shared/src/categories/suggest.test.ts`
- Modify: `shared/src/index.ts`

**Interfaces:**

- Consumes: Task 3's `categoriseAll`, `Categorised`; Task 2's `counterpartyKey`.
- Produces:
  - `type Move = { from: string | null; to: string | null; transactions: Transaction[] }`
  - `preview(transactions: readonly Transaction[], before: Map<string, Categorised>, after: Map<string, Categorised>): Move[]`: only changed categories, grouped by from and to, largest group first.
  - `type Suggestion = { category: string; count: number; how: "hand" | "rule" }`
  - `suggest(transaction: Transaction, transactions: readonly Transaction[], categorised: Map<string, Categorised>): Suggestion | null`: over those with the same key and a category; the most common category, ties broken by the most recent date; `how` is `hand` when most of that category's are by hand.

- [ ] **Step 1: Write the failing tests:** a new rule that takes 3 uncategorised and 1 eating-out gives two moves, `null → g` (3) first; an unchanged ruleset gives `[]`; a deletion moves its transactions to the next rule's category; `suggest` gives `{ category: g, count: 12, how: "hand" }` for 12 hand-set from the same shop; `null` for a transaction without a key, and for one whose key nobody else has.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): the preview of a change, and the inbox's suggestion`.

### Task 5: The validators

**Files:**

- Create: `shared/src/categories/validate.ts`
- Test: `shared/src/categories/validate.test.ts`
- Modify: `shared/src/index.ts`

**Interfaces:**

- Consumes: Task 1's types and patterns, Task 2's `cleanText`.
- Produces (each returns every problem, never quoting a value from the document):
  - `type Parsed<T> = { ok: true; value: T } | { ok: false; problems: string[] }`
  - `parseCategories(value: unknown): Parsed<CategoriesDocument>`: shape and invariants (ids, names in use unique ignoring case and surrounding spaces, groups, `deleted` absent or `true`, `merged_into` names a category in use and not itself)
  - `parseRules(value: unknown): Parsed<RulesDocument>`: shape only (ids unique and well formed, conditions known, types, dates real with `from` ≤ `to`, whole non-negative amounts with `min` ≤ `max`, regexes compile, phrases clean to something, lengths and counts within the limits)
  - `parseOverrides(value: unknown): Parsed<OverridesDocument>`: shape, at most one per transaction
  - `categoriesChangeProblems(next: CategoriesDocument, stored: CategoriesDocument): string[]`: every stored id still present
  - `rulesChangeProblems(next: RulesDocument, stored: RulesDocument, setAccounts: readonly string[], categories: CategoriesDocument): string[]`: every `category` and `takes_from` entry an existing id (or `"uncategorised"`); for rules new or different from the stored one with the same id (`deepEqual`), `accounts` within the set
  - `type OverrideChange = { version: number; set: { transaction: TransactionRef; category: string }[]; clear: TransactionRef[] }`
  - `parseOverrideChange(value: unknown): Parsed<OverrideChange>`
  - `overrideChangeProblems(change: OverrideChange, setAccounts: readonly string[], categories: CategoriesDocument): string[]`: every set entry's account within the set, every category existing, no transaction twice in one change

- [ ] **Step 1: Write the failing tests:** one refusal per rule above, each asserting the problem names the position (`rules, entry 3: …`) and not the value; a valid document of each kind passes; `rulesChangeProblems` accepts an unchanged rule whose `accounts` names an account no longer in the set, and refuses the same rule when its category changed; `categoriesChangeProblems` refuses a document missing a stored id.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): validators for categories, rules and overrides`.

### Task 6: The server's document store

**Files:**

- Create: `server/src/app-data.ts`
- Test: `server/src/app-data.test.ts`

**Interfaces:**

- Consumes: Task 5's parsers, Task 1's empty documents, `writeAtomic` from `@money/shared/node`, `Log` from `log.ts`.
- Produces:
  - `type Kind = "categories" | "rules" | "overrides"`
  - `type Read<T> = { state: "ok"; document: T } | { state: "unreadable" }`
  - `type Saved<T> = { outcome: "saved"; document: T } | { outcome: "stale"; current: T } | { outcome: "unreadable" }`
  - `makeAppData(appDataDir: string, log: Log): AppData`, with
    - `categories(): Promise<Read<CategoriesDocument>>`, `rules(set: string): Promise<Read<RulesDocument>>`, `overrides(set: string): Promise<Read<OverridesDocument>>`
    - `save<T extends { version: number }>(kind: Kind, set: string | null, basedOn: number, next: (current: T) => T): Promise<Saved<T>>`: in the queue, reads the current document, answers `stale` when its version is not `basedOn`, otherwise writes `next(current)` with `version` set to `basedOn + 1`, mode `0o600`, and logs `document kind=<kind> outcome=saved version=<n>`

- [ ] **Step 1: Write the failing tests** over a temporary directory: a missing file reads as the empty document at version 0; a save writes version 1 and a second save based on 0 is `stale` with version 1 as `current`; `rules/` is created on the first rules save; a file that fails its parser is `unreadable`, logs `document kind=rules unreadable` once however often it is read, and is never overwritten; two saves started together are applied one after the other; no log line contains the set key.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): a store for the documents people write`.

### Task 7: `GET /api/data`, and the placeholder goes

**Files:**

- Modify: `server/src/archive.ts` (replace `countByAccount` with `transactionsOf`), `server/src/api.ts` (export `withSession`, `acceptPost(request, limit)`, `csrfHeader`; drop `accounts`, `oneAccount`), `server/src/handler.ts` (routes; `HandlerDeps` gains `appData: AppData`), `server/src/serve.ts` (makes it), `server/testing/world.ts` (`WorldResponse` gains `bytes: Buffer`)
- Create: `server/src/data.ts`, `server/src/http/compress.ts`
- Test: rewrite `server/src/handler.lens.test.ts` over `/api/data`; update `archive.test.ts`, `handler.headers.test.ts`, `handler.static.test.ts`, `leak.test.ts` where they used `/api/accounts`

**Interfaces:**

- Consumes: Task 1's `setsOfPerson`, Task 6's `AppData`.
- Produces:
  - `transactionsOf(dataDir: string, config: Config, accounts: readonly string[]): Promise<Transaction[]>`
  - `acceptsGzip(header: string | string[] | undefined): boolean`; `gzipReply(reply: Reply): Promise<Reply>`
  - `data(context: Context): Promise<Reply>`: `200` with `{ person, lenses: OwnerSet[], transactions, categories: CategoriesDocument, rules: Record<set, RulesDocument>, overrides: Record<set, OverridesDocument> }`; `503` when any of its documents is unreadable.

- [ ] **Step 1: Write the failing tests** in `handler.lens.test.ts`: ana's data holds the sets `ana` and `ana+ben` and the transactions of both accounts; ben's holds only `ana+ben`, its two transactions, and no key `ana` anywhere in `rules` or `overrides`; with `Accept-Encoding: gzip`, the answer has `Content-Encoding: gzip`, `Vary: Accept-Encoding`, and `gunzipSync(bytes)` equals the plain answer's body; the answer holds no `csrf`; `GET /api/accounts` is now `404`; an unreadable `rules/ana.json` makes ana's data `503` and leaves ben's `200`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS, the rewritten and updated tests included.
- [ ] **Step 5: Commit** `feat(server): the person's data in one answer, compressed; the placeholder goes`.

### Task 8: The three writes

**Files:**

- Create: `server/src/documents.ts`
- Modify: `server/src/handler.ts`
- Test: `server/src/handler.documents.test.ts`

**Interfaces:**

- Consumes: Task 5's validators, Task 6's `save`, Task 7's `withSession`, `acceptPost`, `csrfHeader`.
- Produces: `putCategories(context)`, `putRules(context, set: string)`, `postOverrides(context, set: string)`, routed as `PUT /api/categories`, `PUT /api/rules/:set`, `POST /api/overrides/:set` (the log names these patterns). Bodies: `{ version, categories }`, `{ version, rules }`, and an `OverrideChange`. Answers: `200` with the stored document; `409` `{ error: "stale", current }`; `400` `{ error: "invalid", problems }`; `404` for a set the person is not a member of, one with no accounts, or a key not matching `OWNER_SET_KEY`; `403` without the CSRF token; `413` over 524288 bytes; `503` when the stored document, or the categories it is checked against, is unreadable.

- [ ] **Step 1: Write the failing tests:**
  - ana saves her rules, then reads version 1 through `/api/data`; ben's `PUT /api/rules/ana` is `404`, and so is `PUT /api/rules/zed` and `PUT /api/rules/..%2Fsecret`;
  - a save based on an old version is `409` with the current document; an invalid one `400` with problems that hold no value from the body;
  - a 500 KiB rules body is accepted and a 513 KiB one is `413`; a 5 KiB body to `/api/logout` is still `413`;
  - an override set by ben on a shared transaction carries `by: "ben"` and the world's clock as `at`; an override on ana's own account sent to `ana+ben` is `400`;
  - a write without the CSRF token is `403`, cross-site is `403`;
  - after the configuration moves `bnka-solo` to `["ana","ben"]`, `/api/data` still answers for ana, and her `ana` rules, holding an unchanged rule that names `bnka-solo`, can still be saved with another rule added;
  - after the configuration removes ben from `bnka-shared`, his next `PUT /api/rules/ana+ben` is `404`;
  - with `rules/ana.json` unreadable, ana's `PUT /api/rules/ana` is `503` and the file is left as it was;
  - the world's output holds `document kind=rules outcome=saved version=1` and never `ana`, `ben` or anything from a body.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** The body limit is passed to `acceptPost` per route; nothing else changes for the other routes.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): saving categories, rules and overrides, per owner set`.

### Task 9: A synthetic starting point

**Files:**

- Create: `fixtures/app-data/categories.json`, `fixtures/app-data/rules/mila.json`, `fixtures/app-data/rules/mila+tom.json`
- Modify: `scripts/dev.ts` (copy each file into `tmp/dev/app-data/` only when `categories.json` is absent there)
- Test: `fixtures/app-data.test.ts`

**Interfaces:**

- Consumes: Task 5's parsers and change checks, `fixtures/config.json`.

- [ ] **Step 1: Write the failing test:** each file parses; every rule's accounts are within its set in `fixtures/config.json`; every category a rule names exists; categorised over the fixture archive with `categoriseAll`, each set leaves at least 20 transactions uncategorised and categorises at least half.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Write the files** by hand: around 15 categories across the five groups, each with a description; a dozen rules per set over names in `fixtures/counterparties.ts`, using `counterparty_contains`, one `description_contains`, one regex, and one dated rule with `takes_from`. Then the copy in `scripts/dev.ts`.
- [ ] **Step 4: Run** `npm test`, then `npm run dev` and check `tmp/dev/app-data/categories.json` exists and a second start leaves an edited copy alone. Expected: PASS.
- [ ] **Step 5: Commit** `feat(fixtures): categories and rules for development`.

### Task 10: The client's API, amounts, the lens and the router

**Files:**

- Modify: `client/src/api.ts`, `client/src/copy.ts`
- Create: `client/src/format.ts`, `client/src/lens.ts`, `client/src/router.ts`
- Test: `client/src/api.test.ts`, `client/src/format.test.ts`, `client/src/lens.test.ts`, `client/src/router.test.ts`

**Interfaces:**

- Produces:
  - in `api.ts`: `type Data` (the shape of Task 7's answer); `data(): Promise<{ kind: "ok"; data: Data } | { kind: "signed-out" } | { kind: "unavailable" }>`; `type SaveResult<T> = { kind: "ok"; document: T } | { kind: "stale"; current: T } | { kind: "invalid"; problems: string[] } | { kind: "gone" } | { kind: "signed-out" } | { kind: "unavailable" }`; `saveCategories(csrf, version, categories)`, `saveRules(csrf, set, version, rules)`, `saveOverrides(csrf, set, change)`, each a `Promise<SaveResult<…>>`. `404` is `gone`.
  - `formatAmount(amount: number, currency: string): string` with `Intl.NumberFormat` and `minorUnits` from shared
  - `readLens(storage: Storage | null): string | null`, `writeLens(storage, key)`, never throwing, key `money.lens`; `lensLabel(set: OwnerSet, person: string): string` (`"Mine"` when the person is the only member, `"Ours"` otherwise, both from `copy.ts`)
  - `type Screen = "inbox" | "transactions" | "rules" | "categories"`; `screenOf(path: string): Screen` (anything else is `"inbox"`); `pathOf(screen: Screen): string`

- [ ] **Step 1: Write the failing tests:** `data()` parses a 200 and is `unavailable` on a body of the wrong shape; each save sends `PUT`/`POST` with `X-CSRF-Token` and maps 200, 409, 400, 404 (Review Focus 3), 401 and a network failure; `formatAmount(-4612, "EUR")` holds `46.12` and a minus; `readLens` with a throwing storage is `null`; `screenOf("/rules") === "rules"`, `screenOf("/nope") === "inbox"`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): the data and saves, amounts, the lens and the router`.

### Task 11: The client's store and edits

**Files:**

- Create: `client/src/data/store.ts`, `client/src/data/edits.ts`
- Test: `client/src/data/store.test.ts`, `client/src/data/edits.test.ts`

**Interfaces:**

- Consumes: Task 10's `Data`, Task 3's `categoriseAll`.
- Produces:
  - `type Store = { data: Data; categorised: Map<string, Categorised> }`; `storeOf(data: Data): Store`; `withCategories(store, doc)`, `withRules(store, set, doc)`, `withOverrides(store, set, doc)`: each returns a new store, recategorising only the set concerned (all sets for categories)
  - `newId(prefix: "c" | "r", random: (bytes: Uint8Array) => void): string`
  - `type RuleEdit = { kind: "append" | "prepend"; rule: Rule } | { kind: "replace"; rule: Rule } | { kind: "remove"; id: string } | { kind: "move"; id: string; by: -1 | 1 }`; `applyRuleEdit(rules: readonly Rule[], edit: RuleEdit): Rule[] | null` (null when the id is gone)
  - `type CategoryEdit = { kind: "add"; category: Category } | { kind: "update"; id: string; name: string; description: string; group: Group } | { kind: "delete" | "restore"; id: string } | { kind: "merge"; id: string; into: string } | { kind: "unmerge"; id: string }`; `applyCategoryEdit(categories: readonly Category[], edit: CategoryEdit): Category[] | null`: a merge also repoints whatever was merged into `id`; deleting a category also deletes those merged into it
  - `rebaseOverrideChange(change: OverrideChange, base: OverridesDocument, current: OverridesDocument): { change: OverrideChange; conflicts: TransactionRef[] }`
  - `fitsInOneSave(body: unknown): boolean`: `JSON.stringify` byte length ≤ 524288

- [ ] **Step 1: Write the failing tests:** `withRules` changes only that set's categories; each edit, and `null` for an edit whose id no longer exists; merge repointing and cascading delete; `rebaseOverrideChange` keeps an entry the other person didn't touch and drops one they changed; `fitsInOneSave` is false for 4,000 override entries (Review Focus 2).
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): the store in memory, and the edits that can be applied again`.

### Task 12: The table's queries, a dated rule, and rules in words

**Files:**

- Create: `client/src/transactions/query.ts`, `client/src/transactions/dated-rule.ts`, `client/src/rules/describe.ts`, `client/src/rules/stats.ts`
- Test: one `.test.ts` beside each

**Interfaces:**

- Consumes: Task 3's `Categorised`, Task 1's types.
- Produces:
  - `type Filters = { search: string; accounts: string[]; categories: (string | null)[]; how: ("hand" | "rule" | "none")[]; direction: "in" | "out" | null; from: string | null; to: string | null; amountMin: number | null; amountMax: number | null }`; `EMPTY_FILTERS`
  - `type Row = { transaction: Transaction; categorised: Categorised }`
  - `query(rows: readonly Row[], filters: Filters, sort: { by: "date" | "amount" | "counterparty"; descending: boolean }): Row[]`
  - `type GroupBy = "none" | "month" | "year" | "category" | "counterparty" | "account"`; `groupRows(rows: readonly Row[], by: GroupBy): { key: string; count: number; total: number; rows: Row[] }[]`
  - `PAGE = 200`; `shownCount(previous: number, total: number): number`
  - `datedRule(input: { id: string; name: string; from: string; to: string; category: string; takesFrom: string[] }): Rule`; `defaultTakesFrom(categories: readonly Category[]): string[]` (every `day-to-day` category in use, and `"uncategorised"`)
  - `describeMatch(match: Match, names: ReadonlyMap<string, string>): string` (words from `copy.ts`)
  - `ruleStats(rules: readonly Rule[], rows: readonly Row[]): { id: string; takes: number; byHand: number; shadowedBy: string | null }[]`: `byHand` counts rows the rule matches that an override set instead; `shadowedBy` names the first earlier rule that takes every row this rule matches, when it takes none

- [ ] **Step 1: Write the failing tests:** search finds a word in the description, ignoring case; a filter from `2025-07-01` to `2025-07-31` keeps 1 and 31 July and drops 30 June and 1 August, with `process.env.TZ` set to `Pacific/Kiritimati` and then `Pacific/Pago_Pago` inside the test, and restored after (Review Focus 5); group totals cover every row of the group; `shownCount(200, 450) === 400`, `shownCount(400, 450) === 450`; `datedRule` puts the dates and `takes_from` in `match`; `ruleStats` reports `shadowedBy` for a rule fully caught earlier.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): the table's queries, dated rules, and rules described`.

### Task 13: The app around the screens

**Files:**

- Create: `client/src/app/App.tsx`, `client/src/app/App.module.css`, `client/src/app/Menu.tsx`, `client/src/shell/LensSwitch.tsx`
- Modify: `client/src/shell/Shell.tsx` (signed in renders `App`), `client/src/shell/TopBar.tsx` (menu, lens switch in the slot), `client/src/shell/LensSlot.tsx`, `client/src/copy.ts`
- Delete: `client/src/shell/Home.tsx`, `client/src/shell/Home.module.css`

**Interfaces:**

- Consumes: Task 10's API, router and lens; Task 11's store.
- Produces: `App({ api, session })`: loads `api.data()` (loading, unavailable with retry, signed out back to login), holds the `Store`, the current screen (`history.pushState` and `popstate`) and the lens; renders the top bar and one of four screen components, each given `{ store, lens, api, csrf, onStore }`. Until Tasks 14–17, each screen is a heading and a line.

- [ ] **Step 1:** `npm run dev`, log in as mila: the top bar shows the lens switch with Mine and Ours and a menu with the four screens; each opens with its own path, back and forward work, a reload keeps the screen, focus lands on each new `<h1>`. As tom: no lens switch, one lens.
- [ ] **Step 2: Run** `npm test`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 3: Commit** `feat(client): the app's frame, its menu, its routes and the lens switch`.

### Task 14: Inbox

**Files:**

- Create: `client/src/inbox/Inbox.tsx`, `client/src/inbox/Inbox.module.css`, `client/src/inbox/queue.ts`
- Test: `client/src/inbox/queue.test.ts`

**Interfaces:**

- Consumes: Tasks 3, 4, 10, 11.
- Produces: `uncategorisedQueue(rows: readonly Row[], skipped: ReadonlySet<string>): Row[]` (newest first); `alwaysRule(input: { id: string; phrase: string; category: string }): Rule` (`match: { counterparty_contains: [phrase] }`, no direction); `wouldTake(phrase: string, rows: readonly Row[]): number` (uncategorised rows the phrase matches).

- [ ] **Step 1: Write the failing tests:** the queue is newest first and leaves out skipped ones; `alwaysRule` has no `direction`; `wouldTake` counts only uncategorised rows; a transaction whose counterparty cleans to nothing gets no phrase (Review Focus 1).
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the pure part, then the screen as the spec's "Inbox" describes: card, suggestion, categories (suggestion, most used, search), Always with the editable phrase and its count, Just this one, Skip, how many are left, and the empty state. Always is an `append` edit saved through `saveRules`; Just this one an override through `saveOverrides`. A `stale` save of a rule says so and offers to apply it again; a `gone` save says the lens has changed and offers a reload.
- [ ] **Step 4: Run** `npm test`; then `npm run dev`, as mila: categorise one card Always and see the count fall by more than one; one Just this one; skip one, reload, see it again.
- [ ] **Step 5: Commit** `feat(client): the inbox`.

### Task 15: Transactions

**Files:**

- Create: `client/src/transactions/Transactions.tsx`, `TransactionSheet.tsx`, `SelectionBar.tsx`, `DatedRuleSheet.tsx`, `Transactions.module.css`

**Interfaces:**

- Consumes: Tasks 10–12.

- [ ] **Step 1: Build the screen** as the spec's "Transactions" and "A transaction" describe: search, filters each clearable in one tap, sort, group with counts and totals, rows with how the category was set, rows drawn `PAGE` at a time with an `IntersectionObserver` on a sentinel after the last row, selection of rows and of all that match, the bar's three actions, the transaction sheet with why and its three actions. Set by hand and Back to the rules go through `saveOverrides`, with `fitsInOneSave` checked first and a message when it fails; a stale override save is rebased and sent once more, and conflicts are named. A rule for these dates opens `DatedRuleSheet`: name, category, the categories it takes over (`defaultTakesFrom` ticked), the preview, then a `prepend` save.
- [ ] **Step 2: Check by hand** with `npm run dev` at 360 px and at a wide width: filter July 2025, select three, set them to another category by hand; open one and go back to its rule; make a dated rule and see the preview leave a salary alone; scroll past 200 rows.
- [ ] **Step 3: Run** `npm test`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(client): the transaction table, a transaction, and selections`.

### Task 16: Rules

**Files:**

- Create: `client/src/rules/Rules.tsx`, `client/src/rules/RuleEditor.tsx`, `client/src/rules/Preview.tsx`, `client/src/rules/Rules.module.css`

**Interfaces:**

- Consumes: Tasks 4, 11, 12.

- [ ] **Step 1: Build the screen** as the spec's "Rules" describes: numbered list with words, category, takes, set by hand instead, and the shadowed warning; the uncategorised count below; in order or by category; ▲ and ▼ as buttons; the editor with the contains fields as phrases (and the switch to a regular expression), money in, out or both, and the folded rest; every change previewed with `preview` and opening onto its transactions before `saveRules`; a stale save offers to apply the edit again with a fresh preview.
- [ ] **Step 2: Check by hand:** edit a rule and see moves from two categories; move a rule up past one it shadowed and see the preview; delete one; save in two browsers and see the second offered to apply again.
- [ ] **Step 3: Run** `npm test`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(client): the rules, in order, with a preview of every change`.

### Task 17: Categories

**Files:**

- Create: `client/src/categories/Categories.tsx`, `client/src/categories/Categories.module.css`

**Interfaces:**

- Consumes: Tasks 4, 11.

- [ ] **Step 1: Build the screen** as the spec's "Categories" describes: grouped in the fixed order, name, description, this calendar year's total (`date.slice(0, 4)` against today's year from the clock); add; edit; delete and merge, each after a preview of the person's own transactions and the line about the partner's private ones; the folded deleted-and-merged section with restore and unmerge; a restore refused for a name taken says so.
- [ ] **Step 2: Check by hand:** merge one category into another and undo it; delete one and see its transactions fall through; restore it.
- [ ] **Step 3: Run** `npm test`, `npm run typecheck`, `npm run lint`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(client): the household's categories`.

### Task 18: The durable documents

**Files:**

- Modify: `docs/app.md`, `docs/architecture.md`, `docs/user-stories.md`, `CLAUDE.md`, `README.md`

- [ ] **Step 1:** Every item under the spec's "Departures and additions", one document at a time. In `app.md`: "Categories" rewritten for owner sets, the documents, conditions, overrides, deletion and merging, cleaning up text and `takes_from`; "Computing categories" says the browser computes in 5c; "Routes" gains the four routes and loses the placeholder; "Storing what people write" says JSON documents, settled; "Screens" describes the four screens; "Lenses" says a lens is an owner set. In `architecture.md`: "Who writes what" and the diagram's app data; the status line. In `user-stories.md`: E2's new wording. In `CLAUDE.md`: the layout gains `fixtures/app-data/` and `shared/src/categories/`. In `README.md`: the status line.
- [ ] **Step 2: Run** `npm run format:check`. Expected: PASS.
- [ ] **Step 3: Commit** `docs: categorising, as built`.

### Task 19: In a browser, the security review, and the owner's part

- [ ] **Step 1: In a browser,** with `npm run dev`, as mila on a phone over `adb reverse` and on a laptop: a whole evening's flow, inbox to table to rules to categories, in light and dark, with text at 200%, and by keyboard alone. Note anything broken; fix it in the task that owns it.
- [ ] **Step 2: The security review** of the slice, as the spec's "The security review" scopes it, by a fresh reviewer on the most capable model, given the spec and the diff `main..HEAD`. Fix what it finds, each with a test.
- [ ] **Step 3: Close the spec** with a "What moved while it was built" section, as the 5a spec has.
- [ ] **Step 4: Rebase, fast-forward `main` locally, run the full suite there, push, and watch the run.**
- [ ] **Step 5: The owner's part, in production:** after the deploy, log in, make the household's categories, and start the inbox. Nothing changes in infra.
