# Trips, and moved to savings: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trips as a document of their own per owner set, categorised first by the one engine, with a Trips screen, trips in Transactions, date ranges moved out of Rules; and what each lens moved to savings, in Totals.

**Architecture:** A new document kind `trips` beside rules, overrides and one-offs: shared types and validation, a server route and the `/api/data` payload. Categorising gains one step for trips inside `shared/src/categories/categorise.ts`, so every caller sees trips the same way. (The spec says trips are turned into rules placed first; a step inside `assign` gives the same order with no synthetic rule, and is the one place that knows about trips. Record it in the spec's closing section.) The client gains a Trips screen built from the parts Rules and Totals already use. Savings is a configuration flag, a pure counting module and three lines in Totals.

**Tech Stack:** TypeScript run by Node without a build step (erasable syntax only), `node:test`, React bundled by esbuild in `client`, no new dependencies.

**Spec:** `docs/specs/2026-12-17-trips-and-savings.md`. Read it with every task: it is the authority, and this plan argues from it.

## Global Constraints

- No new dependency of any kind (CLAUDE.md, "Ask before adding any dependency").
- Functional style: logic is pure functions over immutable data; I/O at the edges; the clock passed in.
- No silent error handling: no empty `catch`, no defaults that paper over missing data; fail loudly.
- Validate at the boundary: every document is parsed on read and on save; anything not explicitly allowed is refused, and a problem names a position, never a value.
- Logs contain counts, dates and keys only: never a trip's name, an amount, an IBAN or a description. A save logs one line `document kind=trips outcome=<saved|stale|invalid> version=<n>`.
- All data in this repository is synthetic; every invented IBAN uses check digits `00`; no bank is named anywhere, commit messages included; fixture counterparties are held to `fixtures/counterparties.ts`.
- Relative imports carry `.ts` (`.tsx` in client); type-only imports use `import type`.
- Every word the client shows is in `client/src/copy.ts`, every amount, count and date goes through `client/src/format.ts`, in British English, in the quiet voice of `docs/visual-design.md`; no red or green.
- Trip ids match `^t-[a-z0-9]{8,16}$`; names 1 to 100 characters, one line, not blank; at most 1,000 trips per document and 500 payments per trip; a payment in at most one trip; no two trips overlap, touching ends included.
- A trip save is a change `{"version": n, "put": [trip…], "remove": ["t-…"…]}`, an empty change refused, a remove of an unknown id refused, the document after it validated whole.
- Commits: conventional (`type(scope): message`), ending with the line `Claude-Session: https://claude.ai/code/session_01WpKvq6cpyphoZWK7n62QeQ`. Never `--no-verify`; the pre-commit hook runs typecheck, lint, format check and the full suite.
- Run tests through `npm test` (TZ pinned), or `TZ=Europe/Amsterdam node --test <file>` for one file.
- Never read anything under `tmp/`.

## Review Focus

1. **A payment added to a trip whose category is set by hand.** It must not be counted by the trip, must say so on Trips and in the sheet, and the trip's total must still reconcile. Test in Task 3 (categorising) and Task 4 (the trip's panel).
2. **The other person's trip save in between.** A stale save must apply again only when the other save touched none of the same trips, and otherwise show theirs; a put that now overlaps, or adds a payment now in another trip, must come back as problems, not be lost. Tests in Task 1 (`applyTripChange`, problems) and Task 5 (`reapplyTripChange`).
3. **A trip over the days of a date range not yet moved.** The trip takes what it takes alone; the date range only the rest. Test in Task 3.
4. **The move repeated after a half-done first try.** Trips already made are left as they are; only rules are removed. Test in Task 7 (`planMove`).
5. **Savings counted twice.** When both sides of a transfer are in the archive (an imported savings account), only the non-savings side counts. Test in Task 8.

---

### Task 1: The trips document in `shared`

**Files:**

- Modify: `shared/src/categories/documents.ts`, `shared/src/categories/validate.ts`, `shared/src/index.ts`
- Create: `shared/src/categories/trips.ts`, `shared/src/categories/trips.test.ts`
- Test: `shared/src/categories/validate.test.ts`

**Interfaces:**

- Produces, in `documents.ts`: `TRIP_ID = /^t-[a-z0-9]{8,16}$/`; `type Trip = { id: string; name: string; from: string; to: string; category: string; takes_from: string[]; payments: TransactionRef[] }`; `type TripsDocument = { version: number; trips: Trip[] }`; `EMPTY_TRIPS`.
- Produces, in `validate.ts`: `type TripChange = { version: number; put: Trip[]; remove: string[] }`; `parseTrips(value: unknown): Parsed<TripsDocument>`; `parseTripChange(value: unknown): Parsed<TripChange>`; `tripChangeProblems(change: TripChange, stored: TripsDocument, categories: CategoriesDocument, accounts: readonly string[]): string[]`; and `rulesChangeProblems` extended (below).
- Produces, in `trips.ts`: `applyTripChange(stored: readonly Trip[], change: TripChange): Trip[]` (puts replace by id or add, removes drop, result sorted by `from` newest first, ties by `id`); `overlappingTrips(trips: readonly Trip[]): Array<[string, string]>` (pairs of ids, touching ends included); `tripOn(trips: readonly Trip[], date: string): Trip | null`; `isDated(rule: Rule): boolean` (has `date_from` or `date_to`).
- All of these exported from `@money/shared`.

- [ ] **Step 1: Write the failing tests.** In `trips.test.ts`: `applyTripChange` replaces a put by id, adds a new one, drops a removed one, sorts newest `from` first; `overlappingTrips` finds `[2019-07-20..2019-08-02]` and `[2019-08-02..2019-08-05]` (touching) and not `[..08-01]` and `[08-02..]`; `tripOn` returns the trip holding a date and `null` outside every trip. In `validate.test.ts`: `parseTrips` accepts the spec's example; refuses a bad id, a blank name, a 101-character name, a name with a line break, a missing `to`, `from` after `to`, a missing `takes_from`, an unknown key, overlapping trips, one payment in two trips, a payment twice in one trip, 1,001 trips, 501 payments; each problem names a position (`trips[2].name`) and never the value. `parseTripChange` refuses an empty change and an unknown key. `tripChangeProblems` refuses: a remove of an id not stored; a put whose category or `takes_from` entry is not in the categories (deleted and merged ones accepted); a payment added (not in the stored version of that trip) whose account is not in `accounts`; and, after applying, overlaps and a payment in two trips. A stored payment whose account has left the set is not refused. `rulesChangeProblems` refuses a rule whose id is new with a date, and a stored rule without a date changed to have one ("a date range is a trip now"); it accepts a stored dated rule edited with its dates kept or changed, and deleted.
- [ ] **Step 2: Run them to see them fail.** `TZ=Europe/Amsterdam node --test shared/src/categories/trips.test.ts shared/src/categories/validate.test.ts` — FAIL on the missing exports.
- [ ] **Step 3: Implement.** Follow `parseOneOffs`, `parseOneOffChange` and `oneOffChangeProblems` for the envelope, the reference shape and the problem wording. Dates are checked as the rules' dates are.
- [ ] **Step 4: Run them to see them pass**, then `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(shared): the trips document, its change and its checks`.

### Task 2: Trips on the server, and in the client's data

**Files:**

- Modify: `server/src/app-data.ts`, `server/src/documents.ts`, `server/src/handler.ts`, `server/src/data.ts`, `client/src/api.ts`
- Test: `server/src/app-data.test.ts`, `server/src/handler.documents.test.ts`, `server/src/handler.lens.test.ts`, `server/src/leak.test.ts`, `client/src/api.test.ts`

**Interfaces:**

- Consumes: Task 1's types and parsers.
- Produces: `Kind` gains `"trips"`, stored at `trips/<set>.json`; `AppData.trips(set: string): Promise<Read<TripsDocument>>`; `postTrips(context: Context, set: string): Promise<Reply>` at `POST /api/trips/:set`, which saves `applyTripChange(current.trips, change)` when `tripChangeProblems` is empty; `GET /api/data` gains `trips: Record<setKey, TripsDocument>`; the client's `Data` gains `trips: Record<string, TripsDocument>`, parsed with `parseTrips` as `oneOffs` is.

- [ ] **Step 1: Write the failing tests.** The route answers as the one-offs route does: `403` cross-site, `401` signed out, `404` for another set, `400` with problems (including an overlap the stored trips make with a put), `409` with the current document on a stale version, `200` with the stored document sorted newest first, `503` when the stored file is unreadable; exactly one log line per save attempt with `kind=trips` and no name. `/api/data` carries each lens's trips and none of another set's; the leak test finds no trip name in any log. `parseData` refuses a payload whose `trips` is malformed.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement**, following `postOneOffs` and the one-offs read path line for line; `trips/` is created on the first write, `0700`, files `0600`, as for the others.
- [ ] **Step 4: Run them to see them pass**; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(server): the trips document, its route and its place in the data`.

### Task 3: Categorising with trips

**Files:**

- Modify: `shared/src/categories/categorise.ts`, `client/src/data/store.ts`, `client/src/inbox/always.ts`, `client/src/transactions/dated-rule.ts`, `client/src/transactions/why.ts`, `client/src/rules/change.ts`, `client/src/rules/stats.ts`, `client/src/copy.ts`
- Test: `shared/src/categories/categorise.test.ts`, `client/src/data/store.test.ts`, `client/src/transactions/why.test.ts`, and the tests of each caller that construct its arguments

**Interfaces:**

- Consumes: Task 1's `Trip`, `tripOn`, `isDated`; Task 2's `Data.trips`.
- Produces: `Why` gains `{ kind: "trip"; tripId: string; added: boolean; below: string | null }` (`below`: for a trip's days, the resolved category the ruleset's rules without a date give, `null` for uncategorised; for an added payment, `null`). `categoriseAll(transactions, rules, overrides, categories, own, trips: readonly Trip[])` and `categoriseOne(transaction, rules, overrides, categories, trips: readonly Trip[])`: the trips are a required last argument. `store.ts`: `withTrips(store: Store, set: OwnerSet, doc: TripsDocument): Store`, recategorising that set.

The order, inside `assign`, after own accounts and the override: (1) the trip the transaction is added to, when its category resolves; (2) the trip whose days hold its date (`tripOn`), when its category resolves and its `takes_from` holds against a scan over the ruleset's rules **without a date** (merges followed, `"uncategorised"` holding when that scan finds nothing); (3) the ruleset scan as now, dated rules included. A trip whose category is deleted gives nothing, for added payments and days alike. The scan for (2) is compiled once per call, as the ruleset's is.

- [ ] **Step 1: Write the failing tests** in `categorise.test.ts`: an added payment takes the trip's category over a Common rule and over a stored date range; an override beats an added payment; a trip's days take a groceries payment when Groceries is in `takes_from`, and leave a salary; `why.below` is the category the rules would have given; a trip over the days of a stored date range whose category is Holidays still takes the groceries (Review Focus 3) and the date range takes the rest of those days; a deleted trip category gives the rules' answer; a merged one gives the category merged into; an empty `takes_from` takes only added payments; a transfer between own accounts is never in a trip. `why.test.ts`: the why reads "Added to trip <name>" and "By trip <name>: from <date> to <date>, taking over <categories>"; a payment added to a trip but set by hand reads, under its hand-set why, "Added to <name>, but its category is set by hand, so the trip does not count it". `store.test.ts`: `withTrips` recategorises only its set.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement**, then pass `data.trips[set.key]?.trips ?? []` at every caller (the `?? []` is the empty document of a set with no file, which the server always sends; a set missing from `data.trips` is impossible, so prefer reading it as the other documents are read in `categoriseSet`).
- [ ] **Step 4: Run the whole suite**: `npm test`.
- [ ] **Step 5: Commit** `feat(shared): trips come first in categorising`.

### Task 4: The Trips screen, reading

**Files:**

- Create: `client/src/trips/summary.ts`, `client/src/trips/summary.test.ts`, `client/src/trips/Trips.tsx`, `client/src/trips/TripPanel.tsx`, `client/src/trips/Trips.module.css`
- Modify: `client/src/router.ts`, `client/src/router.test.ts`, `client/src/app/Menu.tsx`, `client/src/app/App.tsx`, `client/src/copy.ts`

**Interfaces:**

- Consumes: Task 3's `Why` of kind `trip`; the store's rows (`client/src/data/rows.ts`); the parts Rules uses for its panel and sheet, and Totals' select and page memory.
- Produces: `Place` gains `{ screen: "trips"; trip?: string }`, `/trips` and `/trips/<id>`; in `summary.ts`: `type TripTotal = { trip: Trip; cents: number; count: number; leftOut: number; byCategory: Array<{ category: string | "added"; cents: number }>; otherYear: boolean; handSet: TransactionRef[] }`; `tripTotals(rows, trips, categorised): TripTotal[]`; `type TripYear = { year: number; trips: TripTotal[]; cents: number; outside: number }`; `tripYears(rows, trips, categorised, categories: ReadonlySet<string> | "all", now: Date): TripYear[]`; `tripHeadline(years: TripYear[], now: Date): { cents: number; years: number; perYear: number }`.

Rules of the maths, from the spec: a trip's total is spending (money out less money in, positive when spent) of the transactions whose why names it; another currency left out and counted in `leftOut`; a trip counts whole in the year of its `from`; `otherYear` when any of its payments is dated in another year; `outside` is the spending in the shown trip categories, in that calendar year, of transactions in no trip; a year with `outside` and no trip is a row; the headline averages over the years from the first trip's to this year's, years without a trip as nothing; `handSet` are the trip's added payments whose why is `hand`.

- [ ] **Step 1: Write the failing tests** in `summary.test.ts` for each rule above, including a January trip with an October booking (`otherYear`, counted in January's year), a year with only `outside`, a refund inside a trip reducing it, and a hand-set added payment left out of the total and listed in `handSet` (Review Focus 1). `router.test.ts`: `/trips` and `/trips/t-abcdefgh` round-trip.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement** the maths, then the screen as the spec draws it: the headline, the select ("All trips" and each category with a trip of the lens, kept per lens in the page's memory, "All trips" afresh), years newest first, the outside-any-trip line, the other-year note, the trip's panel on a laptop and sheet on a phone with everything the spec lists except Edit and Delete (Task 5), "Remove from trip" (Task 5) and the empty state. "Show all n in Transactions" is added in Task 6, with the filter it needs. The menu item "Trips" comes after Income.
- [ ] **Step 4: Run the suite.** The fixtures gain trips in Task 9; the screen is checked in the browser then, and its empty state now with `npm run dev`.
- [ ] **Step 5: Commit** `feat(client): the Trips screen, its totals by year and each trip`.

### Task 5: Adding, editing and deleting trips

**Files:**

- Create: `client/src/trips/TripEditor.tsx`, `client/src/trips/editing.ts`, `client/src/trips/editing.test.ts`, `client/src/trips/save.ts`, `client/src/trips/save.test.ts`
- Modify: `client/src/trips/Trips.tsx`, `client/src/trips/TripPanel.tsx`, `client/src/api.ts`, `client/src/copy.ts`

**Interfaces:**

- Consumes: Task 1's `TripChange`, `applyTripChange`, `overlappingTrips`; Task 3's `categoriseAll` and `withTrips`; the shared `preview`; Rules' `Preview.tsx` and its editor's panel and sheet.
- Produces: `api.ts` `postTrips(set: string, change: TripChange): Promise<SaveResult<TripsDocument>>` as for one-offs; `editing.ts`: `type TripForm = { name: string; from: string; to: string; category: string; takesFrom: string[] }`, `formOf(trip: Trip): TripForm`, `newTripForm(trips: readonly Trip[], categories, dates?: { from: string; to: string }): TripForm` (the category of the newest trip, the day-to-day group and uncategorised ticked), `tripOf(form, id, payments): Trip`, `formProblems(form, others: readonly Trip[]): Partial<Record<keyof TripForm, string>>` (overlap said at the dates); `save.ts`: `reapplyTripChange(mine: TripChange, base: TripsDocument, current: TripsDocument): { change: TripChange } | { theirs: Trip[] }` — `theirs` when any trip `mine` puts or removes differs between `base` and `current`.

- [ ] **Step 1: Write the failing tests**: `newTripForm` picks the newest trip's category and ticks the day-to-day group and uncategorised; `formProblems` says the overlap with the other trip's name and dates, and a missing or blank name, a missing date, from after to; `reapplyTripChange` re-bases onto `current` when the other save touched other trips, and returns `theirs` when it touched the same one, or removed it (Review Focus 2).
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement** Add a trip and Edit in one editor, in the panel or the sheet as Rules' editor is, with "What changes" before Save; Delete leading to what changes; "Remove from trip" on each added payment, saving a put of that trip without it; a stale save re-sent once through `reapplyTripChange`, or the other person's version shown in words with "Apply again"; a `400` after re-basing shown as the problems. Escape and Back cancel. While editing, the list rests as Rules' does.
- [ ] **Step 4: Run the suite; try add, edit, overlap, delete and remove in the browser.**
- [ ] **Step 5: Commit** `feat(client): add, edit and delete a trip, with what changes first`.

### Task 6: Trips in Transactions

**Files:**

- Create: `client/src/transactions/TripSection.tsx`, `client/src/transactions/trips.ts`, `client/src/transactions/trips.test.ts`
- Modify: `client/src/transactions/Transactions.tsx`, `TransactionSheet.tsx`, `SelectionBar.tsx`, `RowList.tsx`, `columns.ts`, `filters.ts`, `query.ts`, `remembered.ts`, `FilterBar.tsx`, `dated-rule.ts`, `DatedRuleSheet.tsx`, `client/src/router.ts`, `client/src/copy.ts`, and their tests

**Interfaces:**

- Consumes: Task 3's why; Task 5's `TripEditor`, `postTrips`, `reapplyTripChange`, `newTripForm`.
- Produces: `trips.ts`: `addToTrip(trips: readonly Trip[], trip: string, refs: readonly TransactionRef[]): TripChange` (the payments moved out of any other trip they were in, as puts of both); `removeFromTrips(trips, refs): TripChange`; `tripChoices(trips, date: string | null): Trip[]` (the trip whose days hold the date first, then newest first); the filter `trip?: string`, from `/transactions?trip=<id>` only, as `rule` is.

- [ ] **Step 1: Write the failing tests**: `addToTrip` moves a payment from one trip to another in one change; `removeFromTrips` only touches the trips holding the refs; `tripChoices` order; the `trip` filter shows exactly the transactions whose why names the trip, every account of the lens, chip "Trip: <name>", dropped quietly when the trip is gone, the address handled as the rule filter's is; the row label "Holidays · Spain, summer 2019"; the bar's counts leave out transfers between own accounts and payments already in that trip.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement** the row label, the sheet's **Trip** section between One-off and the category, the bar's **Add to trip… (n)** and **Remove from trip (n)**, the chip, Trips' "Show all n in Transactions" link, and replace the dated rule from the bar with **Make a trip of these dates**: the `TripEditor` over Transactions with the filtered dates. `dated-rule.ts` and `DatedRuleSheet.tsx` are removed if nothing else uses them.
- [ ] **Step 4: Run the suite; try each in the browser.**
- [ ] **Step 5: Commit** `feat(client): trips in Transactions: the row, the sheet, the bar and the filter`.

### Task 7: Date ranges become trips

**Files:**

- Create: `client/src/rules/move-trips.ts`, `client/src/rules/move-trips.test.ts`, `client/src/rules/MoveToTrips.tsx`
- Modify: `client/src/rules/RuleTabs.tsx`, `Rules.tsx`, `RuleEdit.tsx`, `form.ts`, `client/src/data/bands.ts`, `client/src/copy.ts`, and their tests

**Interfaces:**

- Consumes: Task 1's `TripChange`, `isDated`, `overlappingTrips`, `rulesChangeProblems`; Task 5's `postTrips`; the rules' save.
- Produces: `move-trips.ts`: `type MovePlan = { change: TripChange; removeRules: string[]; refused: Array<{ ruleId: string; reason: "overlaps" | "no-end" | "no-start" }>; notKept: Array<{ ruleId: string; conditions: string[] }>; takesEverything: string[] }`; `planMove(rules: readonly Rule[], trips: readonly Trip[], categories: readonly Category[]): MovePlan`.

`planMove`: each dated rule becomes a trip with id `t-` + the rule id without `r-`, name the rule's or its category's, its dates, category, `takes_from` or (when it has none) every category id and `"uncategorised"`, no payments; a rule whose trip id already exists is not put again but is in `removeRules` (Review Focus 4); refused: overlapping another dated rule or a trip, or having only one date; `notKept` lists any other condition by its key.

- [ ] **Step 1: Write the failing tests** for each rule of `planMove`, including the repeat after a half-done move, and for the screen: the Date ranges tab only while the set has a dated rule; the line "n date ranges are not trips yet" with Move them to Trips; the line under the tabs "Trips are checked before these: see Trips." when there is none; Add a rule no longer offers a date; the editor of a stored dated rule keeps its dates editable.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement** the tab, the lines and the sheet: the dated rules by name and dates, the refused with their reason, the not kept, "takes everything on its days", then what changes, saved on its own button: the trips first (`postTrips`), then the rules without `removeRules`; a failure of the second leaves the line, and a repeat only removes rules. Keep the Date ranges band in `bands.ts` for stored dated rules.
- [ ] **Step 4: Run the suite; try the move in the browser.**
- [ ] **Step 5: Commit** `feat(client): move date ranges to trips, and leave Rules with two tabs`.

### Task 8: Moved to savings

**Files:**

- Create: `client/src/totals/savings.ts`, `client/src/totals/savings.test.ts`
- Modify: `shared/src/config/config.ts`, `shared/src/config/config.test.ts`, `server/src/data.ts`, `server/src/handler.lens.test.ts`, `client/src/api.ts`, `client/src/totals/table.ts`, `Totals.tsx`, `note.ts`, `opening.ts`, `client/src/transactions/filters.ts`, `query.ts`, `FilterBar.tsx`, `client/src/copy.ts`, and their tests

**Interfaces:**

- Produces: `Account.savings?: boolean`, checked as `closed` and `fetch` are; `/api/data` and `Data` gain `savingsAccounts: string[]`, the keys of the person's lens accounts with `savings: true`; `savings.ts`: `type SavingsMonth = { into: number; out: number }`, `savingsByMonth(rows, savingsNumbers: ReadonlySet<string>, savingsAccounts: ReadonlySet<string>, months: readonly string[], leaveOutOneOffs: boolean): Map<string, SavingsMonth>`, counting rows that are between own accounts, on an account not in `savingsAccounts`, whose counterparty number is in `savingsNumbers`: money out is `into`, money in is `out`, other currencies left out; the Transactions filter `savings?: "into" | "out" | "both"`, set only by a link.

- [ ] **Step 1: Write the failing tests**: config accepts `savings: true` and refuses `"yes"`; `/api/data` lists the savings accounts of the person's lenses only; `savingsByMonth` counts from the non-savings side, never the savings side (Review Focus 5), skips savings to savings, skips interest (not own), leaves out other currencies and, with the switch, one-offs; Totals shows Savings, Into savings, Out of savings and Moved to savings only for a lens with a savings account, in both views, with Average and Total, not in Spending or Kept, and the note's sentence; each cell opens Transactions with the savings filter and the cell's months; the chip clears in one tap.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the suite.**
- [ ] **Step 5: Commit** `feat: what each lens moved to savings, in Totals`.

### Task 9: The fixtures

**Files:**

- Create: `fixtures/app-data/trips/mila+tom.json`
- Modify: `fixtures/app-data/rules/mila+tom.json`, `fixtures/app-data/rules/mila.json`, `fixtures/app-data/categories.json`, `fixtures/world.ts`, `fixtures/config.json` (generated), `fixtures/app-data.test.ts`, `scripts/demo/story.ts` and `docs/demo.md` if their counts change

**Interfaces:**

- Consumes: everything above; `fixtures/household.ts`'s `TRIPS` (eight summer trips, a booking on the joint account 140 days before each start) and the two weeks away of 2025 in the current date ranges.

- [ ] **Step 1: Write the failing tests** in `fixtures/app-data.test.ts`, as the spec lists: every trip payment resolves to a transaction of the set; no overlap; each summer trip's total is more than its booking; the outside-any-trip line is not empty in the year of the one booking left out; Mila's lens has months with money into and out of savings; Ours has a month with money out of savings; the trips document parses; `rules/mila.json` holds exactly one dated rule; `rules/mila+tom.json` holds none.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Write the data**: the trips (names in the style "Spain, summer 2019", dates from `TRIPS`, the booking added, Holidays; the two 2025 weeks in a new category **Short breaks**, group `irregular`, with a description in the voice of the others; the 2024 booking left out of its trip); remove the four date ranges from `rules/mila+tom.json`; add one made-up dated rule to `rules/mila.json`; `savings: true` on the four savings accounts in `world.ts`, then `npm run fixtures`. Then run `npm run demo` and update `scripts/demo/story.ts`'s counts and `docs/demo.md` if the film's numbers changed (compute them from the data, as before).
- [ ] **Step 4: Run the suite; open Trips, Totals and Rules in `npm run dev -- --fresh`.**
- [ ] **Step 5: Commit** `feat(fixtures): trips, short breaks, a date range to move, and savings accounts`.

### Task 10: The docs

**Files:**

- Modify: `docs/app.md`, `docs/sync.md`, `docs/architecture.md`, `docs/user-stories.md`, `docs/testing.md`, `README.md` if the fixtures' story changed, and the spec's closing section

- [ ] **Step 1: Write** what the spec lists under "Docs to change when it ships", as the durable docs describe the system now (not as history): the trips document and its change in "Storing what people write" and its own section beside One-offs; the formula and the why; a rule's `name` no longer a trip's; Rules' tabs and the move; Transactions; Totals' savings lines; the Trips screen in Screens; the route; `savings` in sync.md's account fields; architecture.md's status, build order (trips and moved to savings built) and the measure for a database; user-stories.md E5's proposal answered; testing.md's fixture paragraph. Then a closing section in the spec, "What moved while building", for every departure.
- [ ] **Step 2: Check** no bank is named, British English, and `npm run format:check`.
- [ ] **Step 3: Commit** `docs: trips and moved to savings are built`.
