# Richer Fixtures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the synthetic household exercise every case of Totals, one-offs, the wall chart and income over time, and pin the development client's date to the archive's end.

**Architecture:**

- The fixture generator (`fixtures/household.ts`, `world.ts`, `generate.ts`) gains:
  - a longer history;
  - a freelancer with his own account;
  - generated one-off events.
- Tests over the generated archive hold the story.
- `fixtures/app-data/` gains Tom's rules and the one-off marks.
- `npm run dev` builds the client with a banner that pins `Date`.

**Tech Stack:** TypeScript run by Node without a build step, `node:test`, esbuild (client build only).

**Spec:** `docs/specs/2026-12-16-richer-fixtures.md`

## Global Constraints

- **Invented data only.**
  - All data is invented. Never derive anything from real data.
  - Every IBAN uses check digits `00`.
  - No bank is named anywhere.
  - Real merchant names are allowed. Every new counterparty or card text goes into `fixtures/counterparties.ts`.
- **Generated files.**
  - Never edit `fixtures/archive/` or `fixtures/config.json` by hand. After any generator change, run `npm run fixtures` and commit the output with it.
  - The generator stays deterministic: fixed seeds, no clock.
- **No new dependency**, runtime or development.
- **British English**, in a quiet, factual voice, in docs and comments.
- **Commits.**
  - Conventional commits, scope `fixtures`, `client` or `tooling`, or none when they span several.
  - Every message ends with `Claude-Session: https://claude.ai/code/session_01WpKvq6cpyphoZWK7n62QeQ`.
  - Never `--no-verify`. The pre-commit hook runs typecheck, lint, format check and the whole suite.
- **The pinned instant** is the day after `END` at 07:30 UTC: `Date.UTC(2026, 9, 7, 7, 30)` while `END` is 6 October 2026.
- **The steady rule** the tests mirror, from `client/src/income/income.ts`:
  - Take the twelve complete months before the pinned instant (October 2025 to September 2026).
  - Find the median. A month is within it when `20 × |cents − median| ≤ |median|`.
  - The income is steady when `within × 4 ≥ count × 3`.
- **Fixture tests compute from the generator's postings or the archive's records**, never by importing client code: the root tsconfig leaves `client/src` out.

## Review Focus

1. **The pin must never reach production.** If the production bundle or the image held the `Date` shift, the app would show the wrong year in production. A test builds the production client and finds no pin in its script.
2. **The one-off ids must not drift.** Every generator change regenerates every id. Task 5 marks ids only after Tasks 2–4. Task 6 changes no generator code, and the app-data test fails if any mark's transaction is missing.
3. **Tom's contribution must not be counted twice.** The old credit from an outside IBAN is removed when the internal transfer replaces it. The test that every transfer between own accounts appears on both covers the new one. A test also holds that no credit on a joint account comes from the old partner IBAN.
4. **The savings must fund the car and the kitchen.** The joint savings must hold enough before each transfer out, or the household spends money it does not have. Interest is paid only on a positive balance. A test holds that the joint savings balance never goes below zero.
5. **An existing `tmp/dev` must not hide the new fixtures.** It keeps its old categories and its old marks on ids that no longer exist. `npm run dev` says when its copies differ from the fixtures, and `--fresh` replaces them.

---

### Task 1: The pinned date, and refreshing the copied app data

**Files:**

- Modify: `fixtures/household.ts`: export `MORNING_AFTER`.
- Modify: `client/build.ts`: export `pinnedClock`; the watch build gains `pinnedNow`.
- Test: `client/build.test.ts`.
- Modify: `scripts/dev.ts`: the pin, the copy of missing documents, `--fresh`, and the hint.
- Modify: `scripts/demo/record.ts`: `DEMO_NOW` becomes `MORNING_AFTER`.

**Interfaces:**

- Produces:
  - `MORNING_AFTER: number` (ms) in `fixtures/household.ts`, equal to `(END + 1) * MS_PER_DAY + 7.5 * 3_600_000`.
  - `pinnedClock(nowMs: number): string` in `client/build.ts`.
  - `watchClient(options: { outdir: string; pinnedNow?: number }, onBuilt)`.
  - `buildClient` gains no such option.

- [ ] **Step 1: Write the failing tests** in `client/build.test.ts`:
  - `pinnedClock(Date.UTC(2026, 9, 7, 7, 30))` is JavaScript that, run with a `window` object whose `Date` is the real one, makes `new window.Date().getTime()` and `window.Date.now()` within a second of that instant.
  - `new window.Date(2020, 0, 1)` still means 1 January 2020.
  - A second reading a few milliseconds later is not earlier than the first: time still runs.
  - A production `buildClient` into a temporary directory writes no script containing the pin's marker. Use a marker comment that `pinnedClock`'s text begins with, such as `/* pinned clock */`.
- [ ] **Step 2: Run** `npm test -- client/build.test.ts` and expect it to fail, because `pinnedClock` is not defined.
- [ ] **Step 3: Implement.**
  - `pinnedClock` renders the same shift as `scripts/demo/page.js`'s first block: an offset from the real clock, and a subclass of `Date` whose no-argument constructor and `now()` add it. It begins with the marker.
  - `optionsOf` gains a third parameter `pinnedNow: number | undefined`. When it is set, the `main` options get `banner: { js: pinnedClock(pinnedNow) }`.
  - Only `watchClient` passes it. `buildClient` passes `undefined`.
- [ ] **Step 4: Change `scripts/dev.ts`.**
  - It passes `pinnedNow: MORNING_AFTER` to the watch build.
  - It copies the fixture app data on every run with `force: false`, so it never overwrites.
  - With `--fresh` (read from `process.argv`), it copies with `force: true`. The session secret is not among the fixtures' files, so it stays.
  - Without `--fresh`, when `tmp/dev/app-data/categories.json` differs from `fixtures/app-data/categories.json`, it prints one line: `the copied app data differs from the fixtures; npm run dev -- --fresh replaces it`.
  - It prints the pinned date once at start: `client pinned to 2026-10-07`.
- [ ] **Step 5: Change `scripts/demo/record.ts`.** It imports `MORNING_AFTER` and uses it for `DEMO_NOW`. Its comment keeps its meaning.
- [ ] **Step 6: Run the checks.** `npm run typecheck && npm test` passes.
- [ ] **Step 7: Commit.** `feat(tooling): npm run dev pins the client to the morning after the fixtures' last night, and can refresh their copied app data`

### Task 2: A history from 2019, with 2020's lockdowns

**Files:**

- Modify: `fixtures/household.ts`.
- Modify: `fixtures/counterparties.ts`.
- Test: `fixtures/archive.test.ts`.
- Regenerate: `fixtures/archive/` and `fixtures/config.json`.

**Interfaces:**

- Produces: `START = utcDay(2019, 1, 12)`. `RESTAURANTS` and `BARS` are exported from `household.ts` (the test reads them). `LOCKDOWNS: readonly (readonly [number, number])[]` is exported: `[utcDay(2020, 3, 15), utcDay(2020, 5, 31)]` and `[utcDay(2020, 10, 14), utcDay(2021, 6, 4)]`.

- [ ] **Step 1: Write the failing tests** in `fixtures/archive.test.ts`:
  - `the history starts on 12 January 2019`: the earliest booking date in `shown` is `2019-01-14`, the first business day the generator books on, or whatever the regenerated archive's first date is, as long as it is in January 2019 and not the 1st.
  - `2020 has no card payment abroad`: no `shown` item dated 2020 has a description whose first line ends in a country code other than `NLD`.
  - `restaurants and bars take nothing during the lockdowns`: no item whose counterparty is in `RESTAURANTS` or `BARS` is dated inside a `LOCKDOWNS` window.
- [ ] **Step 2: Run** `npm test -- fixtures/archive.test.ts` and expect the three tests to fail.
- [ ] **Step 3: Implement.**
  - `START` moves to 2019.
  - `SALARY`, `HEALTH_PREMIUM` and `ENERGY_ADVANCE` gain 2019 and 2020, continuing their trends.
  - `TRIPS` gains a trip abroad in July or August 2019 with its own merchants, and a week in the Netherlands in August 2020 with domestic merchants.
  - Inside `LOCKDOWNS`, restaurant and bar chances are zero and takeaway's chance doubles.
  - Any other yearly item that starts in 2021 or later and would misread for 2019 or 2020 gets a sensible value.
- [ ] **Step 4: Run** `npm run fixtures`. Add every new counterparty and card text to `fixtures/counterparties.ts`, and remove any that went unused.
- [ ] **Step 5: Run the checks.** `npm test` passes. If an app-data threshold in `fixtures/app-data.test.ts` fails, add the new trip's merchants to the holiday rule in `fixtures/app-data/rules/mila+tom.json`. Do not loosen the test.
- [ ] **Step 6: Commit.** `feat(fixtures): the household's history starts in 2019, with 2020's lockdowns and a holiday at home`

### Task 3: Tom, a freelancer with his own account

**Files:**

- Modify: `fixtures/world.ts`.
- Modify: `fixtures/household.ts`. Tom's life may live in a new `fixtures/freelance.ts` that `household.ts` calls.
- Modify: `fixtures/counterparties.ts`.
- Test: `fixtures/archive.test.ts`.
- Regenerate: the archive and the config.

**Interfaces:**

- Consumes: `MORNING_AFTER` (Task 1) and `START` (Task 2).
- Produces:
  - `AccountKey` gains `"bnka-tom"`, and `ROLES` gains `"tom"`.
  - The account: IBAN `NL00BNKA0000000005`, holder `"T. Bakker"`, owners `["tom"]`, `reach: { api: BNKA_API, import: "history" }`.
  - `CONFIG.banks.bnka.consents` is `["mila", "tom"]`, and `bnka-tom` names `consent: "tom"`.
  - `CLIENTS` is exported: the invented client names.
  - A helper `steady(cents: readonly number[]): boolean` lives in the test file. A comment says it mirrors `client/src/income/income.ts`.

- [ ] **Step 1: Write the failing tests** in `fixtures/archive.test.ts`. "The twelve months" are October 2025 to September 2026.
  - `Mila's salary is steady`: summed per month, the credits on `bnka-personal` from her employers pass `steady`.
  - `Tom's client payments are flexible`: summed per month, the credits on `bnka-tom` from `CLIENTS`, with €0 for a month with none, fail `steady`.
  - `Tom's money in and out cross`: per month, everything in and everything out on `bnka-tom`. Their 12-month running averages, from the twelfth month on, change which is higher at least once.
  - `Tom's contribution comes from his own account`: no record on a joint account has the counterparty IBAN `NL00BNKC0000000004`. Each month from February 2019 has a transfer from `bnka-tom` to the joint account with the contribution's description.
- [ ] **Step 2: Run** `npm test -- fixtures/archive.test.ts` and expect the four tests to fail.
- [ ] **Step 3: Implement.**
  - **The account.** Set it up in `world.ts` as above. `ownersOf` maps `"T. Bakker"` to `["tom"]`. Update the comment above `CONSENT` to say each person's own consent fetches their own account.
  - **The contribution.** In `household.ts`, the monthly credit from `PARTNER` becomes `internal(day, "tom", "joint", "standing", contribution, ["Bijdrage huishouden"])`. Remove `PARTNER` if nothing else uses it.
  - **Tom's income.**
    - Three or four invented clients, each a "B.V.", paying by transfer, with invented IBANs.
    - Invoices for each month's work are paid 2 to 8 weeks later, in irregular amounts. Some months have two payments and some none.
    - A lean stretch from February to September 2023 has little work.
    - A large project payment comes in 2025.
    - Over the twelve months, the income must be flexible. Check it with the test, not by tuning blindly: the story should read as freelance work.
  - **Tom's spending.**
    - His own lunches, bars and clothes.
    - A phone bill.
    - A monthly software subscription.
    - Quarterly VAT to `Belastingdienst`, with the description `Omzetbelasting` and the quarter.
  - **The lean stretch.** His spending outruns his income long enough that the averages cross.
  - **His buffer.** `simulate` starts `bnka-tom` with a buffer, for example €12,000, so the story never needs money he does not have.
- [ ] **Step 4: Run** `npm run fixtures`, then update `fixtures/counterparties.ts`.
- [ ] **Step 5: Run the checks.** `npm test` passes. The fixture app-data tests may now fail for lack of `tom`'s rules or preferences:
  - Add `fixtures/app-data/preferences/tom.json`'s `"tom": "bnka-tom"` default.
  - Add a minimal `fixtures/app-data/rules/tom.json` (the client rule only) so they pass.
  - Task 5 completes them.
- [ ] **Step 6: Commit.** `feat(fixtures): Tom freelances, from an account of his own`

### Task 4: One-offs that are one-offs

**Files:**

- Modify: `fixtures/household.ts` (or `freelance.ts` for the bike).
- Modify: `fixtures/counterparties.ts`.
- Test: `fixtures/archive.test.ts`.
- Regenerate: the archive.

**Interfaces:**

- Produces: `Event` gains `oneOff?: true`, so a generated one-off can be found from `simulate()`'s postings. `simulate` stays exported.

- [ ] **Step 1: Write the failing tests** in `fixtures/archive.test.ts`:
  - `the household's one-offs`: `simulate()`'s postings with `oneOff` include:
    - in 2023, a car payment on a joint account;
    - in 2025, at least two kitchen payments on a joint account;
    - in 2022, a laptop on `bnka-personal`;
    - in 2024, a credit from Mila's parent on `bnka-personal`;
    - in 2025, a bike on `bnka-tom`.
  - `the joint savings never go below zero`: running sum per day over `bnka-joint-savings` and `bnkb-joint-savings`, taking the switch's move into account by treating them as one account.
  - `Ours' averages cross with the one-offs, and not without them`:
    - Over the accounts owned by `mila+tom`, per month, money in is everything credited from outside that set, and money out is everything debited to outside it. Transfers between the set's own accounts, and the card settlement, are left out.
    - From the twelfth month on, the 12-month running averages change which is higher at least once.
    - With the `oneOff` postings removed, they never do.
- [ ] **Step 2: Run** `npm test -- fixtures/archive.test.ts` and expect the tests to fail.
- [ ] **Step 3: Implement.**
  - **The car.** In 2023 a replacement car is paid to a garage. `Autobedrijf Van Dijk` is already in the list. Before it, a transfer from the joint savings to the joint account.
  - **The kitchen.** In 2025, from an invented kitchen company: a deposit, then payment on delivery about two months later, and a fitter's invoice. Each is preceded by a transfer from the joint savings.
  - **Saving toward them.** The joint savings save toward both: for example, a monthly standing order from the joint account to the joint savings from 2021, and the existing buffer transfers.
  - **Mila's laptop** in 2022 is an iDEAL payment to `Coolblue B.V.` of about €1,400.
  - **Mila's gift.** In 2024, a credit from an invented parent's account, with a description such as `Schenking`.
  - **Tom's bike** in 2025, from a bike shop.
  - **Sizes.** Size the car and the kitchen so Ours crosses with them and not without. If the 2022–2023 energy advances alone make Ours cross, adjust the contributions' growth, not the test.
- [ ] **Step 4: Run** `npm run fixtures`, then update `fixtures/counterparties.ts`.
- [ ] **Step 5: Run the checks.** `npm test` passes.
- [ ] **Step 6: Commit.** `feat(fixtures): a car, a kitchen, a laptop, a gift and a bike`

### Task 5: Categories, rules, preferences and the marks

**Files:**

- Modify: `fixtures/app-data/categories.json`.
- Modify: `fixtures/app-data/rules/mila.json` and `rules/mila+tom.json`.
- Create or complete: `fixtures/app-data/rules/tom.json` and `fixtures/app-data/preferences/tom.json`.
- Replace: `fixtures/app-data/one-offs/mila+tom.json`.
- Create: `fixtures/app-data/one-offs/mila.json` and `fixtures/app-data/one-offs/tom.json`.
- Test: `fixtures/app-data.test.ts`.

**Interfaces:**

- Consumes: the archive after Task 4 (no generator change from here on).

- [ ] **Step 1: Write the failing tests** in `fixtures/app-data.test.ts`:
  - `every owner set of the fixtures has a rules file and a one-offs file`: `mila`, `tom` and `mila+tom`. This replaces "both owner sets … have a rules file".
  - `the marks are the household's one-offs`:
    - Every marked transaction is one of `simulate()`'s `oneOff` postings, matched by account, date and amount.
    - Every `oneOff` posting the set can see is marked, except where its account's view hides it.
    - At least one mark in `mila` is a credit.
    - At least one mark has a note and at least one has none.
    - Every `at` is before `MORNING_AFTER`.
- [ ] **Step 2: Run** `npm test -- fixtures/app-data.test.ts` and expect the tests to fail.
- [ ] **Step 3: Write the documents.**
  - **Categories.** "Freelance income" and "Gifts received" in the income group, each with a description in the house voice. Add "Subscriptions" only if no existing category fits the software.
  - **Rules.**
    - `rules/tom.json`: clients, VAT, phone, the software, lunch and bars. Lunch and bars may stay partly uncategorised.
    - `mila.json`: the gift and any merchant from Tasks 2–4 on her accounts.
    - `mila+tom.json`: the garage, the kitchen company and the fitter, and the new trips.
    - Each set still passes "categorise over half … and leave a good deal to do".
  - **Preferences.** `preferences/tom.json` names `tom`'s default account.
  - **The marks.** Find each one-off's transaction id from the regenerated archive, from the view the set sees: the API record where both sources cover it. Notes:
    - car: none;
    - kitchen deposit and delivery: `Kitchen`;
    - fitter: none;
    - laptop: `New laptop`;
    - gift: `From mum and dad`;
    - bike: `New bike`.

    Each `by` is a person of the set. Each `at` falls in the week before `MORNING_AFTER`, in a plausible order.
- [ ] **Step 4: Run the checks.** `npm test` passes.
- [ ] **Step 5: Commit.** `feat(fixtures): Tom's rules, the new categories, and each lens's one-offs`

### Task 6: The demo, the docs, and the spec's close

**Files:**

- Modify: `scripts/demo/story.ts`: the counts and the closing line.
- Modify: `docs/testing.md`, `docs/app.md`, `docs/demo.md`.
- Modify: `docs/specs/2026-12-16-richer-fixtures.md`: a closing section.

- [ ] **Step 1: Find the demo's new counts.**
  - Run `npm run demo`. It fails at the first `waitFor` whose count changed.
  - Read the new counts from the running film, or compute them with a one-off script over the server's data: Ours' inbox left before and after the "Always" choice.
  - Update `story.ts`.
- [ ] **Step 2: Change the closing line** to `"Pots and a plan for the year come next."`.
- [ ] **Step 3: Record the film.** Run `npm run demo` again. It records to `tmp/demo/out/` without error. Watch the first and last frames, or the GIF, for sense.
- [ ] **Step 4: Update the docs.**
  - `docs/testing.md`: the archive's paragraph gets the new transaction count, the year files and the account count. Add that it starts in 2019, has a salaried earner and a freelancer, a lean stretch and household one-offs.
  - `docs/app.md`: the fixture logins say Tom now owns his own account and has two lenses. The single-lens case is covered by the server's test world (check that this is true, and name the test). Also `npm run dev`'s pinned date and `--fresh`, wherever `npm run dev` is described.
  - `docs/demo.md`: where it names the pinned date, it now comes from `MORNING_AFTER`.
  - The spec gets a closing section, "What moved while building".
- [ ] **Step 5: Run the checks.** `npm run typecheck && npm run lint && npm run format:check && npm test` passes.
- [ ] **Step 6: Commit.** `docs: the richer fixtures are built`, with the demo story in the same commit or its own `chore(tooling)` commit.
