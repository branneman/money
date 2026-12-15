# The built-in rule in Between us: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Rules screen shows the step the app takes before any rule, as a built-in rule at
the top of Between us; a rule it made idle says so in its row and can be deleted from its
panel; and the editor does not let a rule name the lens's own accounts.

**Architecture:**

- The built-in rule is never stored. One id, `OWN_RULE_ID = "own-accounts"`, names it in
  addresses (`/rules/between-us/own-accounts`, `/transactions?rule=own-accounts`); no stored
  rule can have it, since a rule's id matches `/^r-[a-z0-9]{8,16}$/`.
- Transactions treats a rule filter on `OWN_RULE_ID` as "between own accounts".
- The Rules screen draws the built-in row before the stored Between us rules, and reads it
  with a reading of its own, through the same panel and sheet as any rule, without Edit.
- The editor's account ticks get the lens's own numbers (`ownNumbersOf(store.data, lens)`) and
  keep them out of reach.

**Tech Stack:** TypeScript without a build step, React 19 in `client`, `node:test`.

**Spec:** docs/specs/2026-12-15-built-in-rule.md (variant A of "Rules: what is built in" on
the design canvas). It follows docs/specs/2026-12-14-between-own-accounts.md, built on this
branch.

## Global Constraints

- **The words, in `client/src/copy.ts`, verbatim:**
  - `Built in` (the row's tag)
  - `Between own accounts` (its title)
  - `counterparty account is another account with the same owners` (its words in the list)
  - `Between us · built in, checked before every rule` (its place, above its title)
  - `Built in. It follows the accounts and their owners in the configuration, so it has no Edit and cannot be deleted.`
  - Conditions: `Counterparty account` → `Another account with the same owners`; `These accounts` → the lens's own accounts under their owners, as a rule's counterparty accounts are shown
  - Category: `None: neither spending nor income`
  - `before any rule sees them` (after `Takes n transactions`, with the dot as the by-hand part has)
  - Between us's tab line: `Money between our lenses: contributions, loans, and between the two of us. Checked first: what is built in, then these, in this order.`
  - Under the ticks: `Money between these is built in, as Own accounts.`
  - The others field, for a lens's own number typed there: `Money between this lens's own accounts is built in, as Own accounts: a rule cannot name them.`
  - The idle rule's line, as it is today: `Takes none: everything it matches is between own accounts.`
- **The built-in row is not counted** in the Between us tab's number.
- **"Own accounts" in the quiet weight** wherever the built-in row shows its category (the
  `.ownAccounts` class the transactions table uses).
- **No route, document, validator or server change.** Nothing new is stored.
- **Every commit passes the pre-commit hook.** Tests through `npm test`, or
  `TZ=Europe/Amsterdam node --test <file>`. Every IBAN in a test uses check digits `00`; no bank
  is named.

## Review Focus

1. **A lens with no transfers between its own accounts**, or a single account: the built-in
   row still shows, takes 0, and offers no "Show all". Task 2.
2. **An address naming the built-in rule in another tab** (`/rules/common/own-accounts`) or
   reached while another lens is shown: it opens Between us with the built-in rule read, in
   the lens shown, never another lens. Task 2's `place.test.ts`.
3. **A stored rule that already names an own account**: opening and saving its edit unchanged
   writes it unchanged; unticking it then cannot be undone by ticking. Task 4.
4. **Transactions remembered with `rule=own-accounts`**, then a lens switch: the filter stays
   valid in every lens (the built-in rule exists in each), and its chip reads its title. Task 1.
5. **While a rule is edited**, the built-in row rests with the list and cannot be chosen.
   Task 2, checked by hand in Task 5.

---

### Task 1: Transactions knows the built-in rule

**Files:**

- Create: `client/src/rules/built-in.ts`, `client/src/rules/built-in.test.ts`
- Modify: `client/src/transactions/query.ts`, `FilterBar.tsx`, `Transactions.tsx`,
  `remembered.ts`, `arrival.ts` (wherever a rule id is checked against the lens's rules), their
  tests, `client/src/copy.ts`

**Interfaces:**

- Produces:
  - `OWN_RULE_ID = "own-accounts"` in `client/src/rules/built-in.ts`.
  - `isBuiltIn(id: string): boolean`.
  - `query.ts`: a rule filter equal to `OWN_RULE_ID` keeps exactly the rows whose
    `categorised.own` is true.
  - The rule chip names it `rulesCopy.builtInTitle` ("Between own accounts").
  - Wherever a remembered or arriving rule id is checked against the lens's rules, `OWN_RULE_ID`
    counts as present in every lens.

- [ ] **Step 1: Write the failing tests.**
  - `query.test.ts`: filtering a mix of own and categorised rows on `OWN_RULE_ID` keeps only
    the own rows; on a stored rule's id, no own row.
  - `remembered.test.ts` / `arrival.test.ts` (whichever holds the check): a view with
    `rule: OWN_RULE_ID` stays valid in a lens with no stored rules.
  - `router.test.ts`: `/transactions?rule=own-accounts` and `/rules/between-us/own-accounts`
    round-trip through `placeOf` and `urlOf`.
  - A chip test, at the level `FilterBar`'s chip label is tested today: the label for
    `OWN_RULE_ID` is the built-in title.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test` and see it pass.**
- [ ] **Step 5: Commit** `feat(client): Transactions can be shown what the built-in rule takes`.

### Task 2: The built-in rule leads Between us

**Files:**

- Modify: `client/src/rules/built-in.ts` (and its test), `reading.ts`, `place.ts`, `lists.ts`,
  `RuleList.tsx`, `RulePanel.tsx`, `Rules.tsx`, `Rules.module.css`, `client/src/copy.ts`, and
  their tests

**Interfaces:**

- Consumes: Task 1's `OWN_RULE_ID`, `isBuiltIn`; `ownNumbersOf(data, set)` from
  `client/src/data/store.ts`; `OwnNumbers` from `@money/shared`.
- Produces:
  - `type BuiltInReading = { place: string; title: string; line: string; conditions: ConditionRow[]; category: string; takes: number; latest: Transaction[] }`
  - `builtInReadingOf(rows: readonly Row[], own: OwnNumbers, names: ReadonlyMap<string, string>, household: Household): BuiltInReading`
    in `built-in.ts`: takes = the rows whose `categorised.own` is true; latest = the four
    newest of them (`byNewest`), as `readingOf` gives a rule's; the "These accounts" row
    renders the lens's own accounts as `conditionsOf` renders a `counterparty_accounts`
    condition of their numbers.
  - `resolveRules`: a place whose rule is `OWN_RULE_ID` resolves to
    `{ kind: "here", tab: "between-us", rule: OWN_RULE_ID }`, whatever tab the address names.
  - `RuleList` gains `builtIn: { takes: number } | null` (given only in Between us) drawn first,
    unnumbered, with the tag, its words, its category in the quiet weight and its takes, ringed
    when `current === OWN_RULE_ID`, chosen through `onChoose`'s counterpart
    `onChooseBuiltIn(opener: HTMLElement)`; on a phone the same two lines as a Between us rule.
  - `builtInSide(reading: BuiltInReading, onShowAll: () => void): Side` in `RulePanel.tsx`:
    no actions; the line under the title; the conditions and category as `RuleBody` lays them
    out; takes with "before any rule sees them"; the latest; "Show all n in Transactions" when
    it takes any, navigating to `{ screen: "transactions", rule: OWN_RULE_ID }`.
  - Between us's tab line becomes the spec's.
  - In Between us with no rule named, on a laptop the built-in rule is read, as the tab's
    first rule is today; with no stored rules, the built-in row still shows, and the
    "No rules here yet." hint does not.

- [ ] **Step 1: Write the failing tests.**
  - `built-in.test.ts`: over a store with own transfers and other rows, `builtInReadingOf`
    takes the own rows only, its latest are the four newest, and "These accounts" names the
    lens's own accounts; over a lens with none, takes is 0 and latest is empty.
  - `place.test.ts`: `{ tab: "common", rule: OWN_RULE_ID }` and `{ tab: null, rule: OWN_RULE_ID }`
    resolve to Between us with the built-in rule, in the lens given.
  - `lists.test.ts` (or wherever `ruleRead` is tested): in Between us on a laptop with none
    chosen, the built-in rule is the one read.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement**, the screen through `Rules.tsx`: `chosen` may now be the built-in
      rule, the side is `builtInSide` for it, and `counts["between-us"]` is unchanged.
- [ ] **Step 4: Run `npm run typecheck` and `npm test`** and see both pass.
- [ ] **Step 5: Commit** `feat(client): the built-in rule leads Between us`.

### Task 3: A rule made idle says so, and can go

**Files:**

- Modify: `client/src/rules/RuleList.tsx`, `RulePanel.tsx`, `Rules.tsx`, `editing.ts` (if a
  helper belongs there), and their tests

**Interfaces:**

- Consumes: `RuleStats.ownOnly` (already built), `editingOf(rule, household)`,
  `EditState.mode`.
- Produces:
  - `ListLook` gains `ownOnlyOf: (rule: Rule) => boolean`; a row whose rule is own-only shows
    `rulesCopy.ownOnly` under its words, in every tab, on a laptop and a phone.
  - `readSide` gains `onDelete: (() => void) | null`: given when `reading.ownOnly`, it puts a
    **Delete this rule** key (the edit's existing copy) under the own-only line, and pressing
    it starts the edit in `mode: "delete"`, so the deletion's preview shows as Edit's
    "Delete this rule" leads to.
  - `deletingOf(rule: Rule, household: Household): EditState` in `editing.ts`: `editingOf`
    with `mode: "delete"`.

- [ ] **Step 1: Write the failing tests.** `editing.test.ts`: `deletingOf` is `editingOf` with
      `mode: "delete"`. A `RuleList` cells test, at the level the cells are tested today (or a
      pure helper extracted for it): an own-only rule's cells carry the line, another rule's
      do not.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test` and see it pass.**
- [ ] **Step 5: Commit** `feat(client): a rule the built-in rule made idle says so, and can be deleted`.

### Task 4: The editor leaves out the lens's own accounts

**Files:**

- Modify: `client/src/rules/AccountTicks.tsx`, `form.ts`, `ConditionFields.tsx`,
  `RuleEdit.tsx`, `use-rule-save.ts` (wherever the edit gets its lens), `client/src/copy.ts`,
  and their tests

**Interfaces:**

- Consumes: `ownNumbersOf(store.data, lens)`.
- Produces:
  - `AccountTicks` gains `own: OwnNumbers`. A tick whose number is in `own` is disabled unless
    it is ticked; so one already ticked can be unticked, and then cannot be ticked again. A
    group holding any own account shows `Money between these is built in, as Own accounts.`
    under its ticks, tied to them with `aria-describedby`.
  - `othersTicked(form, household, own)`: an own number typed among the others is not ticked;
    it stays in the field.
  - The form's validation (where the others field's problem comes from today) gains: a number
    among the others that is one of `own` and was not stored on the rule is a problem, with the
    Global Constraints' words.

- [ ] **Step 1: Write the failing tests** in `form.test.ts`: opening a rule that names an own
      account and saving unchanged gives the stored numbers exactly; `othersTicked` leaves a
      typed own number in the field; validation reports a newly typed own number and not one
      stored. A tick test at the level `AccountTicks` or its helper is tested: an own unticked
      account is disabled, an own ticked one is not.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test` and see it pass.**
- [ ] **Step 5: Commit** `feat(client): the editor keeps a rule off the lens's own accounts`.

### Task 5: The fixture, checked by hand, and the docs

**Files:**

- Modify: `fixtures/app-data/rules/mila+tom.json`, `docs/app.md`,
  `docs/specs/2026-12-15-built-in-rule.md`, `docs/specs/2026-12-14-between-own-accounts.md`

- [ ] **Step 1: Rename the fixture rule** `r-fromown001` to **Contributions from our private
      accounts**. Run `npm test` (the fixture tests read app-data).
- [ ] **Step 2: Check in `npm run dev`**, as each fixture person (logins in docs/app.md), on a
      laptop width and a phone width:
  - Between us leads with the built-in row, its count unchanged.
  - Choosing it reads as the spec says, with no Edit, and "Show all" opens Transactions with
    the chip "Between own accounts" and only own transfers.
  - `/rules/common/own-accounts` opens Between us with it read.
  - A rule written to name only a savings account of the lens shows the idle line in its row,
    and its panel's Delete leads to the deletion's preview.
  - In the editor, the lens's own accounts are greyed with the line; another lens's are not.
  - While a rule is edited, the built-in row rests with the list.
  - Write down what you saw. Stop the dev server you started, by its process id, and close the
    browser.
- [ ] **Step 3: Update `docs/app.md`.** The Rules screen entry: the built-in row, its reading,
      its address, the tab line, the idle line in a row and Delete in its panel, the editor's
      own accounts. The router entry: `own-accounts` as a rule id on Rules and Transactions.
- [ ] **Step 4: Close both specs** with a section saying what moved while building, or that
      nothing did.
- [ ] **Step 5: Run `npm run format`, then commit** `docs: the built-in rule is built`.
