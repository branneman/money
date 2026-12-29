# What recurs: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The What recurs screen: payment series found in the lens's history, each answered once with "Does it come back?", a list of what recurs with a Save for it tick, and the monthly amount to set aside for the ticked costs; stored as a new document per owner set.

**Architecture:** A new document kind `recurring` beside trips and one-offs: shared types, validation and the change, a server route and the `/api/data` payload, built line for line on the trips document. Finding series and working out amounts are pure functions in `client/src/recurs/`, run in the browser over the categorised rows, as Totals is; categorising itself does not change. The screen is built from the parts Trips, Totals and Rules already use.

**Tech Stack:** TypeScript run by Node without a build step (erasable syntax only), `node:test`, React bundled by esbuild in `client`, no new dependencies.

**Spec:** `docs/specs/2026-12-29-what-recurs.md`. Read it with every task: it is the authority, and this plan argues from it. Its last section (5e) is not built.

## Global Constraints

- No new dependency of any kind (CLAUDE.md, "Ask before adding any dependency").
- Functional style: logic is pure functions over immutable data; I/O at the edges; the clock passed in (`now: Date`), never read inside a pure function.
- No silent error handling: no empty `catch`, no defaults that paper over missing data; fail loudly.
- Validate at the boundary: the document is parsed on read and on save; anything not explicitly allowed is refused, and a problem names a position, never a value.
- Logs contain counts, dates and keys only: never a cost's name, an amount, an IBAN or a description. A save logs one line `document kind=recurring outcome=<saved|stale|invalid> version=<n>`.
- All data in this repository is synthetic; every invented IBAN uses check digits `00`; no bank is named anywhere, commit messages included; fixture counterparties are held to `fixtures/counterparties.ts`.
- Relative imports carry `.ts` (`.tsx` in client); type-only imports use `import type`.
- Every word the client shows is in `client/src/copy.ts`, every amount, count and date goes through `client/src/format.ts`, in British English, in the quiet voice of `docs/visual-design.md`; no red or green; the signal colour only where the spec puts the signal.
- Ids: a cost `^rc-[a-z0-9]{8,16}$`, a dismissal `^rd-[a-z0-9]{8,16}$`. Names 1 to 100 characters, one line, not blank. At most 500 costs and 1,000 dismissals; 1 to 12 anchors a series; an anchor in at most one cost or dismissal, a category the `of` of at most one, in the whole document.
- `basis`: series `latest | last-12 | own`; category `average | last-12 | own`; hand `own` only. `own` present exactly when the basis is `own`: `amount` an integer 1 to 100,000,000 (smallest unit), `rhythm` one of `monthly | quarterly | half-yearly | yearly`, `from` optional `YYYY-MM`.
- The change: `{"version": n, "put": [cost…], "remove": ["rc-…"…], "dismiss": [dismissal…], "restore": ["rd-…"…]}`; an empty change refused; a remove or restore of an unknown id refused; the document after it validated whole. Route `POST /api/recurring/<set>`, a member only.
- Series numbers, from the spec: amounts split where one is more than 1.25 times the one before; windows monthly 26–35 days (at least 4), quarterly 84–98 (3), half-yearly 175–190 (3), yearly 350–380 (2); passed-over payments at most a quarter of the chain's own, rounded down; tried in that order.
- Commits: conventional (`type(scope): message`), ending with the line `Claude-Session: https://claude.ai/code/session_01WpKvq6cpyphoZWK7n62QeQ`. Never `--no-verify`; the pre-commit hook runs typecheck, lint, format check and the full suite.
- Run tests through `npm test` (TZ pinned), or `TZ=Europe/Amsterdam node --test <file>` for one file.
- Never read anything under `tmp/`, nor `.env` files.

## Review Focus

1. **A payment counted twice.** A series on the list whose payments sit in a category that is also on the list: the category's year must leave those payments out, ticked or not. Test in Task 4.
2. **Both people answer the same found series.** The second save must drop its answer for what the newer document already answered and say so, not come back as a `400`. Test in Task 7 (`reapplyRecurringChange`).
3. **Anchors after the history moved.** New payments joining a series, a series split in two by a price jump, one series holding the anchors of two entries: the spec's tie rules, and nothing shown as found again. Test in Task 4.
4. **An ended series.** It counts nothing on `latest` and `last-12`, keeps counting on `own`, and the lead's count follows. Test in Task 4.
5. **A category with too little history.** A set whose first transaction is in March 2023 has no complete 2023; with no complete year the basis falls back to the last 12 months and says so. Test in Task 4.

---

### Task 1: The recurring document in `shared`

**Files:**

- Modify: `shared/src/categories/documents.ts`, `shared/src/categories/validate.ts`, `shared/src/index.ts`
- Create: `shared/src/categories/recurring.ts`, `shared/src/categories/recurring.test.ts`
- Test: `shared/src/categories/validate.test.ts`

**Interfaces:**

- Produces, in `documents.ts`: `RECURRING_COST_ID = /^rc-[a-z0-9]{8,16}$/`, `DISMISSAL_ID = /^rd-[a-z0-9]{8,16}$/`; `type Rhythm = "monthly" | "quarterly" | "half-yearly" | "yearly"` and `RHYTHMS` in that order; `type CostOf = { series: TransactionRef[] } | { category: string } | { hand: true }`; `type OwnAmount = { amount: number; rhythm: Rhythm; from?: string }`; `type RecurringCost = { id: string; name: string; of: CostOf; basis: "latest" | "last-12" | "average" | "own"; own?: OwnAmount; save: boolean }`; `type Dismissal = { id: string; of: { series: TransactionRef[] } | { category: string } }`; `type RecurringDocument = { version: number; costs: RecurringCost[]; dismissed: Dismissal[] }`; `EMPTY_RECURRING`.
- Produces, in `validate.ts`: `type RecurringChange = { version: number; put: RecurringCost[]; remove: string[]; dismiss: Dismissal[]; restore: string[] }`; `parseRecurring(value: unknown): Parsed<RecurringDocument>`; `parseRecurringChange(value: unknown): Parsed<RecurringChange>`; `recurringChangeProblems(change: RecurringChange, stored: RecurringDocument, categories: CategoriesDocument, accounts: readonly string[]): string[]` (unknown remove or restore ids; anchors a put or dismiss adds that are not of `accounts`; categories in `of` not in the categories, deleted and merged ones counting as in; and the whole document after the change through `parseRecurring`).
- Produces, in `recurring.ts`: `applyRecurringChange(stored: RecurringDocument, change: RecurringChange): Omit<RecurringDocument, "version">` (puts replace by id or add, removes drop, dismisses replace by id or add, restores drop; costs and dismissals keep their stored order, new ones appended); `answeredRefs(doc: RecurringDocument): Map<string, string>` (identity of each anchor → the entry's id); `answeredCategories(doc): Map<string, string>`.
- All exported from `@money/shared`.

- [ ] **Step 1: Write the failing tests.** `validate.test.ts`: `parseRecurring` accepts the spec's example; refuses, each with a position and no value: a bad `rc-` or `rd-` id, a duplicate id, a blank, 101-character or two-line name, an unknown key anywhere, an `of` with two kinds or none, 0 or 13 anchors, an anchor in two entries, a category in two entries, each basis not allowed for its kind (`average` on a series, `latest` on a category, anything but `own` on a hand cost), `own` missing on `own` or present on another basis, an amount of 0, 100,000,001, 1.5 or a string, an unknown rhythm, a `from` of `2027-13` or `2027-1`, `save` missing or not a boolean, 501 costs, 1,001 dismissals. `parseRecurringChange` refuses an empty change and an unknown key. `recurringChangeProblems`: a remove of an unknown id, a restore of an unknown id, an anchor of another set's account, an unknown category; a deleted category in `of` is accepted. `recurring.test.ts`: `applyRecurringChange` replaces a put by id, appends a new one, drops a removed one, does the same for dismissals; `answeredRefs` and `answeredCategories` map to the entry's id.
- [ ] **Step 2: Run them to see them fail.** `TZ=Europe/Amsterdam node --test shared/src/categories/recurring.test.ts shared/src/categories/validate.test.ts`: FAIL on the missing exports.
- [ ] **Step 3: Implement**, following `parseTrips`, `parseTripChange` and `tripChangeProblems` for the envelope, the reference shape (`refProblems`) and the wording of problems.
- [ ] **Step 4: Run them to see them pass**, then `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(shared): the recurring document, its change and its checks`.

### Task 2: The recurring document on the server, and in the client's data

**Files:**

- Modify: `server/src/app-data.ts`, `server/src/documents.ts`, `server/src/handler.ts`, `server/src/data.ts`, `client/src/api.ts`, `client/src/data/store.ts`, and the client tests that build a `Data` by hand (as the trips' commit `b055c73` touched them)
- Test: `server/src/app-data.test.ts`, `server/src/handler.documents.test.ts`, `server/src/handler.lens.test.ts`, `server/src/leak.test.ts`, `client/src/api.test.ts`, `client/src/data/store.test.ts`

**Interfaces:**

- Consumes: Task 1's types and parsers.
- Produces: `Kind` gains `"recurring"`, stored at `recurring/<set>.json`; `AppData.recurring(set: string): Promise<Read<RecurringDocument>>`; `postRecurring(context, set)` at `POST /api/recurring/:set`, saving `applyRecurringChange(current, change)` when `recurringChangeProblems` is empty; `GET /api/data` gains `recurring: Record<setKey, RecurringDocument>`; the client's `Data` gains `recurring`, parsed with `parseRecurring`; `api.ts` `postRecurring(set: string, change: RecurringChange): Promise<SaveResult<RecurringDocument>>`; `store.ts` `withRecurring(store: Store, set: OwnerSet, doc: RecurringDocument): Store` (no recategorising: categorising does not read it); `newId`'s prefix gains `"rc" | "rd"`.

- [ ] **Step 1: Write the failing tests.** The route answers as the trips route does: `403` cross-site, `401` signed out, `404` for another set, `400` with problems (an anchor outside the set, a category not in the categories), `409` with the current document on a stale version, `200` with the stored document, `503` when the stored file is unreadable; one log line per save attempt with `kind=recurring` and no name; a body over 512 KiB is `413`. `/api/data` carries each lens's recurring document, the empty one at version 0 for a set without a file, and none of another set's; the leak test finds no cost name in any log. `parseData` refuses a payload whose `recurring` is malformed.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement**, following `postTrips` and the trips' read path line for line; `recurring/` is created on the first write, `0700`, files `0600`.
- [ ] **Step 4: Run them to see them pass**; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(server): the recurring document, its route and its place in the data`.

### Task 3: Finding series

**Files:**

- Create: `client/src/recurs/series.ts`, `client/src/recurs/series.test.ts`

**Interfaces:**

- Consumes: `Row` (`client/src/transactions/query.ts`), `Category`, `counterpartyKey`, `identityOf`, `Rhythm` and `RHYTHMS` from `@money/shared`.
- Produces: `type Series = { key: string; name: string; rhythm: Rhythm; payments: Row[] /* oldest first */; latest: Row; change: { at: Row; before: number } | null; next: string /* YYYY-MM */; ended: boolean; anchors: TransactionRef[] /* the most recent 12, newest first */ }`; `findSeries(input: { rows: readonly Row[]; categories: readonly Category[]; now: Date }): Series[]`, ordered by the latest payment, newest first; `perYear(rhythm: Rhythm): number` (12, 4, 2, 1); `rhythmMonths(rhythm): number` (1, 3, 6, 12).

What it reads, how it splits, the windows, the chain and the passed-over rule, and "ended", are the spec's (Series), and the numbers are in Global Constraints. `name` is the counterparty as the latest payment shows it. A chain: start at the oldest payment not yet in a series; take, each time, the earliest later payment whose gap from the last one taken is in the window; payments sooner than the window are passed over; when no payment is in the window the chain ends, and the next chain starts at the oldest payment left. `next` is the latest payment's month plus `rhythmMonths`; `ended` when `now` is after the first day of `next` plus half the rhythm: 15 days for monthly, and 1½, 3 and 6 calendar months for quarterly, half-yearly and yearly (1½ months read as 1 month and 15 days).

- [ ] **Step 1: Write the failing tests**, each over a handful of rows built in the test: a monthly series on the 1st, with weekends moved to Monday, is one monthly series; three yearly payments 364, 367 days apart are yearly; a yearly series with a one-off of a similar amount in between keeps the one-off out; two yearly costs at one counterparty at €310 and €780 are two series; a price rising 4% a year for 7 years stays one series and `change` names the latest rise; weekly groceries at one shop are no series; a monthly series is never also read as quarterly or yearly; 3 monthly payments are not a series, 4 are; 1 yearly payment is not, 2 are; a monthly series whose last payment is four months ago has `ended`; income, between-us, not-spending, money in, another currency, between own accounts, one-offs and rows with no counterparty key are not read; `anchors` holds the newest 12; after adding newer payments, the series still contains the old anchors.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** `feat(client): find what recurs in a lens's history`.

### Task 4: The list and its amounts

**Files:**

- Create: `client/src/recurs/amounts.ts`, `client/src/recurs/amounts.test.ts`, `client/src/recurs/list.ts`, `client/src/recurs/list.test.ts`

**Interfaces:**

- Consumes: Task 1's types, `answeredRefs`, `answeredCategories`; Task 3's `findSeries`, `Series`, `perYear`; `monthlySums` and `countedRows` (`client/src/totals/counting.ts`) and `calendarMonth` (`months.ts`).
- Produces, in `amounts.ts`: `type CategoryYears = { years: Array<{ year: number; cents: number; count: number }>; basisYears: number[]; fallback: boolean; leftOutOneOffs: number; leftOutSeries: number; months: string[] /* the "next" months, e.g. ["02","07"], empty for through the year */ }`; `categoryYears(input: { rows; categories; category: string; leaveOut: ReadonlySet<string> /* identities */; now: Date }): CategoryYears`; `lastTwelve(rows: readonly Row[], now: Date): number`.
- Produces, in `list.ts`: `type Found = { kind: "series"; series: Series } | { kind: "category"; category: Category; years: CategoryYears }`; `type CostLine = { cost: RecurringCost; series: Series | null; years: CategoryYears | null; state: "counts" | "not-found" | "ended"; year: number | null /* cents */; month: number | null /* unrounded cents */; next: { month: string } | { months: string[] } | "through-the-year" | null }`; `type RecurList = { found: Found[]; saved: CostLine[]; notSaved: CostLine[]; dismissed: Array<{ dismissal: Dismissal; label: string }>; savedYear: number; savedMonth: number; notSavedMonth: number; counting: number; total: number }`; `recurList(input: { rows: readonly Row[]; categories: readonly Category[]; doc: RecurringDocument; now: Date }): RecurList`; `defaultTick(rhythm: Rhythm | null): boolean` (true unless monthly; a category is `null`, true).

The rules, from the spec (The cost, Amounts): a found series belongs to the stored entry with the most of its anchors in it, ties to a cost over a dismissal, then the entry listed first; any other found series holding an entry's anchors is answered and shown nowhere; `found` is every series not ended and not answered, and every category of the `irregular` group with spending in its basis years that is neither a cost's nor a dismissal's `of`; a category's year leaves out one-offs and the payments of every series that is a cost's; `latest` is the latest payment times `perYear`; `last-12` sums the last 12 complete calendar months; `own` is `amount × perYear(rhythm)`; an ended series counts nothing on `latest` and `last-12`; a cost whose series is not found or whose category is deleted counts nothing (a merged category is followed); `month` is `year / 12` unrounded and the totals add unrounded months; `counting` is how many costs count, `total` how many costs there are; `saved` and `notSaved` each by year, largest first, those counting nothing last.

- [ ] **Step 1: Write the failing tests.** `amounts.test.ts`: the average of 2023–2025 with a one-off left out; a set starting in March 2023 averages 2024 and 2025 only; a set starting in 2026 falls back to the last 12 months with `fallback`; a payment of a series on the list is left out of its category (Review Focus 1); `months` names February and July when each holds a fifth or more, and is empty for a spread category. `list.test.ts`: Yes-then-new-payments keeps the cost and adds nothing to `found`; a series split by a price jump of more than 1.25 times: the part with the most anchors is the cost's, the other is answered and nowhere (Review Focus 3); one series holding a cost's and a dismissal's anchors goes to the cost; an ended series on `latest` and on `last-12` counts nothing and is `ended`; on `own` it counts (Review Focus 4); a deleted category is `not-found`; the spec's figures: eight saved costs totalling €8,114 a year and €676 a month from unrounded months; `defaultTick`.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** `feat(client): the list of what recurs, and what to set aside`.

### Task 5: The fixtures

**Files:**

- Modify: `fixtures/household.ts`, `fixtures/counterparties.ts` (only if a new counterparty is needed), `fixtures/archive/` (generated by `npm run fixtures`), `fixtures/app-data.test.ts`
- Create: `fixtures/recurs.test.ts`, `fixtures/app-data/recurring/mila+tom.json`, `fixtures/app-data/recurring/mila.json`, `fixtures/app-data/recurring/tom.json`
- Modify if their counts change: `scripts/demo/story.ts`, `docs/demo.md`

**Interfaces:**

- Consumes: Task 3's `findSeries`, Task 4's `recurList`, Task 1's `parseRecurring`; the way `fixtures/app-data.test.ts` already categorises the generated archive with the fixture documents.

- [ ] **Step 1: Plant**, in `household.ts`, what the spec lists under Fixtures: a monthly subscription cancelled in 2025; an insurance monthly until December 2024 and yearly from January 2025; two yearly costs from one counterparty in different months at different amounts; a one-off at a recurring counterparty at a different amount; a yearly payment on a weekend day moved to the Monday. Then `npm run fixtures`.
- [ ] **Step 2: Write the failing test** `fixtures/recurs.test.ts`: for each owner set, `findSeries` over the categorised archive, at the fixtures' morning after the last night, gives exactly an expected list written in the test (counterparty, rhythm, ended), and none of the decoys (the weekly groceries; the counterparties with no rhythm). First run it printing what it finds, check every entry against the generator by reading `household.ts`, and tune the detection's numbers in Task 3's module only if a planted series or decoy comes out wrong, with a unit test for the case that moved them. Record any number changed for the spec's closing section.
- [ ] **Step 3: Write the documents** `fixtures/app-data/recurring/<set>.json`: in `mila+tom`, the canvas's state as far as the archive allows: series and categories confirmed (Holidays, Home and garden, Clothes, Short breaks, the municipal tax, the car insurance, the water board), one series with its own amount to yearly from the month after the fixtures' last night, one dismissal, and three found left to answer; a short list in each private set. Ids made with the right prefixes; anchors that resolve. Add to `fixtures/app-data.test.ts`: each document parses; every anchor resolves to a transaction of its set; `recurList` over each set has `found.length` 3 for `mila+tom` and a non-zero `savedMonth`.
- [ ] **Step 4: Run the suite**; run `npm run demo` only if the film's counts depend on what changed, and update `scripts/demo/story.ts` and `docs/demo.md` from the data if so.
- [ ] **Step 5: Commit** `feat(fixtures): what recurs, planted with its decoys, and each lens's list`.

### Task 6: The What recurs screen, reading

**Files:**

- Create: `client/src/recurs/WhatRecurs.tsx`, `client/src/recurs/CostPanel.tsx`, `client/src/recurs/WhatRecurs.module.css`
- Modify: `client/src/router.ts`, `client/src/router.test.ts`, `client/src/app/Menu.tsx`, `client/src/app/App.tsx`, `client/src/copy.ts`, `client/src/copy.test.ts` if it lists keys, `client/src/format.ts` and its test if a month or rhythm form is missing

**Interfaces:**

- Consumes: Task 4's `recurList`; `rowsOf`; the panel and sheet parts Trips uses (`client/src/trips/TripPanel.tsx`), Totals' table styles.
- Produces: `Place` gains `{ screen: "what-recurs"; cost?: string }`, `/what-recurs` and `/what-recurs/<id>`; the menu item "What recurs" after Trips, with the count of `found` and the signal dot, as the inbox's count is shown, nothing when nought.

- [ ] **Step 1: Write the failing tests**: `router.test.ts` round-trips `/what-recurs` and `/what-recurs/rc-abcdefgh`; the menu shows the count; the copy for the lead in its three states ("Save €676 a month for 8 of the 22 costs that recur: €8,114 a year.", "Nothing is on the list yet. Below is what recurs in your history, to look at.", "Nothing recurs in your history yet."), each rhythm's words ("Yearly, Jan · 6 times", "Quarterly · since 2022", "Monthly · since 2023"), each basis's words ("Series, yearly", "Category, average year", "Series, to yearly in Jan", "Our own amount"), "Ended: last paid in June 2026", "Not found in your history any more", "11 more, €539 a month".
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement** the screen as the spec's The screen draws it and the canvas lays it out, reading only: the lead; Found in your history with Yes and No present but not yet saving (Task 7); the list, saved then the subtotal then not saved with three shown and the rest behind the "more" row, which opens them in place; the tick shown; turned down folded at the bottom; the panel on a laptop and the sheet on a phone with the sentence, the years or payments, the latest change and the basis radios shown; the phone layout (one found item at a time, the tick at the left, not saved as one row). Keys and cells never wrap (`white-space: nowrap`, as the canvas fixed). Every amount through `format.ts`, whole euros.
- [ ] **Step 4: Run the suite; open the screen in `npm run dev -- --fresh` at a laptop and a phone width**, over the fixtures of Task 5, and compare with the canvas's figures' shape.
- [ ] **Step 5: Commit** `feat(client): the What recurs screen, its list and each cost`.

### Task 7: Answering and editing

**Files:**

- Create: `client/src/recurs/save.ts`, `client/src/recurs/save.test.ts`, `client/src/recurs/editing.ts`, `client/src/recurs/editing.test.ts`, `client/src/recurs/AddCost.tsx`
- Modify: `client/src/recurs/WhatRecurs.tsx`, `client/src/recurs/CostPanel.tsx`, `client/src/copy.ts`

**Interfaces:**

- Consumes: Task 1's `RecurringChange`, `applyRecurringChange`, `answeredRefs`, `answeredCategories`; Task 2's `postRecurring`, `withRecurring`, `newId`; Task 4's `recurList`, `defaultTick`; `client/src/trips/save.ts` as the pattern.
- Produces, in `editing.ts`: `yesTo(found: Found, newId: () => string): RecurringCost` (name from the counterparty or category, the default basis, `save: defaultTick`); `noTo(found: Found, newId: () => string): Dismissal`; `withFreshAnchors(cost: RecurringCost, series: Series | null): RecurringCost`; `type OwnForm = { amount: string; rhythm: Rhythm; from: string }` and `ownProblems(form: OwnForm): Partial<Record<keyof OwnForm, string>>`; `handCost(form: { name: string } & OwnForm, newId): RecurringCost`. In `save.ts`: `reapplyRecurringChange(mine: RecurringChange, base: RecurringDocument, current: RecurringDocument): { change: RecurringChange | null; dropped: string[] /* names already answered */ } | { theirs: Array<RecurringCost | Dismissal> }` and `saveRecurringChange` as `saveTripChange` is.

The rules, from the spec: Yes and No each save at once; the tick, the basis, an own amount, a rename and Remove each save a put of that cost with `withFreshAnchors`; Remove from What recurs is a remove; Bring back is a restore; Add a cost by hand offers a category not yet answered or a cost of its own. `reapplyRecurringChange`: a put or dismiss whose anchors or category the current document already answers under another id is dropped and named in `dropped`; if what is left touches an entry the other person changed, return `theirs`; else the rest re-based on the current version, `null` when nothing is left.

- [ ] **Step 1: Write the failing tests**: `yesTo` on a yearly series ticks it, on a monthly one does not, on a category ticks it with basis `average`; `noTo` keeps the anchors; `withFreshAnchors` writes the series' newest 12; `ownProblems` refuses an empty, a zero or a non-number amount and a bad month, and accepts `12,50` and `12.50`; `reapplyRecurringChange`: the other person said Yes to the same series → my Yes is dropped and named, nothing sent (Review Focus 2); they said No while I said Yes → dropped and named; they ticked another cost → mine re-based; they renamed the cost I ticked → `theirs`.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement** the saving on the screen: Yes, No, the tick (row and panel), the basis radios and the own amount's fields with "From", Rename, Remove from What recurs, Bring back, Add a cost by hand (a sheet with the two kinds), the stale save re-sent once through `reapplyRecurringChange` with "Tom already answered Basic-Fit Nederland B.V." for each dropped name, the other person's version shown in the trips' words with "Apply again", a `400` shown as problems. Escape and Back close a sheet without saving.
- [ ] **Step 4: Run the suite; try each in the browser** over the fixtures.
- [ ] **Step 5: Commit** `feat(client): answer what recurs, tick, and edit a cost`.

### Task 8: Each figure opens onto its transactions

**Files:**

- Modify: `client/src/transactions/filters.ts`, `query.ts`, `FilterBar.tsx`, `remembered.ts`, `client/src/router.ts`, `client/src/recurs/CostPanel.tsx`, `client/src/copy.ts`, and their tests

**Interfaces:**

- Consumes: Task 4's `CostLine`; the Savings filter (`savings?`) as the pattern.
- Produces: the filter `recurs?: { cost: string; year?: number }`, set only from `/transactions?recurs=<id>` or `?recurs=<id>&year=<yyyy>`, shown as a chip "What recurs: <name>" or "What recurs: <name>, 2024", dropped quietly when the cost is gone; it shows exactly the cost's payments (a series' payments, or the category's counted rows in its basis years, less what the category leaves out), every account of the lens.

- [ ] **Step 1: Write the failing tests**: the filter shows exactly a series cost's payments, and a category cost's payments for one year with a one-off and a listed series' payment left out; the chip reads as above and clears in one tap; the address round-trips; an unknown cost id drops the filter.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Implement**, and link each year in the panel and the series' payments to it.
- [ ] **Step 4: Run the suite; follow each link in the browser.**
- [ ] **Step 5: Commit** `feat(client): what recurs opens onto its payments in Transactions`.

### Task 9: The docs

**Files:**

- Modify: `docs/app.md`, `docs/architecture.md`, `docs/user-stories.md`, `docs/testing.md`, `README.md` if the fixtures' story changed, and the spec's closing section

- [ ] **Step 1: Write** what the spec lists under "Docs to change when the slice is built", as the durable docs describe the system now: in app.md, the recurring document under Storing what people write (the list of documents, `recurring/` created on first write) and a section of its own after Trips, the route in Routes, `/api/data`'s `recurring`, the screen under Screens (ten screens, What recurs after Trips in the menu), the Transactions filter; in architecture.md, 5d's line with What recurs built; in user-stories.md, B3 answered and B1's "found in our history and confirmed by us" answered for what is found; in testing.md, the fixture test. Then a closing section in the spec, "What moved while building", for every place the code departed from it (any tuned number, any copy changed).
- [ ] **Step 2: Check** that no bank is named, the English is British, and `npm run format:check` passes.
- [ ] **Step 3: Commit** `docs: what recurs is built`.
