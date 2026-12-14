# Rules in three tabs: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

This plan holds the slices one at a time. Slice 1 landed on `main` on 2026-12-14; slices 2
and 3 follow it, Tasks 5 to 14; Task 14 runs after Task 10.

## Slice 1: every household account by its key

**Goal:** a rule, a transaction's row, its sheet and the search name every household account
by its key, the other person's private accounts included, never by its IBAN.

**Architecture:** the server adds `otherAccounts` to `GET /api/data`: the accounts outside the
person's lenses whose owners each share a set with them, with owners and compact IBAN, chosen
by a pure function in `shared`. The client builds one `Household` lookup (by number and by
key) from `lenses`, `accountNumbers` and `otherAccounts`, and every place that now calls
`ownKeyOf` or `ownAccountOf` uses it instead.

**Tech stack:** TypeScript run by Node without a build step (erasable syntax only), `node:test`,
React in the client, bundled by esbuild.

**Spec:** [docs/specs/2026-12-14-rules-in-three-tabs.md](../specs/2026-12-14-rules-in-three-tabs.md),
section "Slice 1".

### Global Constraints

- Erasable TypeScript only; relative imports end in `.ts` or `.tsx`; type-only imports use
  `import type`.
- No new dependency anywhere.
- Every word the client shows lives in `client/src/copy.ts`, in British English, in the app's
  calm voice.
- Invented IBANs use check digits `00` (`NL00...`); banks are `bnka`, `bnkb`, `bnkc`.
- Numbers are compared with `plainIban` (`shared/src/util/iban.ts`) on both sides.
- No silent defaults: an own account with no lens is a thrown `Error`, never a guess.
- Run one test file with `TZ=Europe/Amsterdam node --test <file>`; the whole suite with
  `npm test`; also `npm run typecheck`, `npm run lint`, `npm run format:check`. The pre-commit
  hook runs all four; never bypass it.
- Conventional commits, scope the workspace; end each message with
  `Claude-Session: https://claude.ai/code/session_01WpKvq5NdRYFXExmt4w7hAq`.
- Owners in words: one owner is their key with a capital ("Mila's"), several are "our",
  mirroring the lens labels (`client/src/lens.ts`: one member is Mine, several are Ours). The
  spec's example ("Mila bnka-mila, bnkb-mila; Tom ...") would clash with the `; ` that joins a
  rule's conditions, so the words are "Mila's bnka-mila or bnkb-mila or Tom's bnka-tom"; the
  spec's closing section says so when the slice lands.

### Review Focus

- **A number written another way** (spaces, lower case) in a rule or on a transaction still
  finds its account: the lookup compares `plainIban` on both sides. (Task 2 test.)
- **A third person who shares no set with the person**, or a set that holds one, never
  reaches them. (Task 1 test, person `cara`.)
- **An account with no IBAN** (a card) is left out and breaks nothing. (Task 1 test.)
- **A number of anyone outside the household** in a rule stays exactly as stored, next to
  named ones. (Task 3 test.)
- **The other person's data stays cut**: ben receives ana's private account's key, owners and
  number, and still none of its transactions, rules or overrides. (Task 1 test.)

---

### Task 1: The server sends the other accounts

**Files:**

- Modify: `shared/src/categories/owner-sets.ts`, `shared/src/categories/owner-sets.test.ts`
- Modify: `server/src/data.ts`, `server/src/handler.lens.test.ts`
- Modify: `docs/app.md` (the person's data, the cut, the line in Between own accounts)

**Interfaces:**

- Produces, exported from `@money/shared` (the index already re-exports `owner-sets.ts`):

  ```ts
  export type OtherAccount = { owners: string[]; number: string };
  export const otherAccountsOf = (config: Config, person: string): Record<string, OtherAccount>;
  ```

  `owners` are the account's set's members (sorted, as `ownerSetsOf` gives them); `number` is
  `plainIban(iban)`. Keys in `ownerSetsOf` order, accounts in their set's order.

- Produces, on the wire: `GET /api/data` gains `otherAccounts: Record<string, OtherAccount>`.

- [ ] **Step 1: Write the failing tests** in `owner-sets.test.ts`, over a config of its own:
      `ana-solo` (ana, `NL00 BNKA 0000 0000 01`, written with spaces), `shared` (ana, ben,
      `NL00BNKA0000000002`), `ben-solo` (ben, `NL00BNKA0000000003`), `ben-card` (ben, no IBAN),
      `cara-solo` (cara, `NL00BNKA0000000004`), `ben-cara` (ben, cara, `NL00BNKA0000000005`).

  ```ts
  test("another person's account reaches only someone who shares a set with every owner", () => {
    assert.deepEqual(otherAccountsOf(config, "ana"), {
      "ben-solo": { owners: ["ben"], number: "NL00BNKA0000000003" },
    });
    assert.deepEqual(otherAccountsOf(config, "ben"), {
      "ana-solo": { owners: ["ana"], number: "NL00BNKA0000000001" },
      "cara-solo": { owners: ["cara"], number: "NL00BNKA0000000004" },
    });
    assert.deepEqual(otherAccountsOf(config, "cara"), {
      "ben-solo": { owners: ["ben"], number: "NL00BNKA0000000003" },
    });
  });

  test("a person who shares no set receives no other account", () => {
    assert.deepEqual(otherAccountsOf(config, "dan"), {});
  });
  ```

  (`ben-card` has no IBAN; `shared` and `ben-cara` are never another's for a member; `ben-cara`
  is not cara's to give ana, nor `shared` ben's to give cara.)

- [ ] **Step 2: Run them to see them fail**
      `TZ=Europe/Amsterdam node --test shared/src/categories/owner-sets.test.ts`
      Expected: FAIL, `otherAccountsOf` is not exported.

- [ ] **Step 3: Implement `otherAccountsOf`** in `owner-sets.ts`: the people the person shares
      a set with are the members of `setsOfPerson`; an account qualifies when its set is not
      one of the person's, every member of its set is among those people, and its
      `config.accounts[key].iban` is defined.

- [ ] **Step 4: Run them to see them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Change the lens tests** in `handler.lens.test.ts`: add
      `otherAccounts: Record<string, { owners: string[]; number: string }>` to its `Data`
      type. Ana's test asserts `data.otherAccounts` is `{}`. Ben's test asserts it is
      `{ "bnka-solo": { owners: ["ana"], number: "NL00BNKA0000000001" } }`, and replaces the
      two `response.body.includes(...)` checks with the same checks over everything else:

  ```ts
  const elsewhere = JSON.stringify({ ...data, otherAccounts: null });
  assert.equal(elsewhere.includes("bnka-solo"), false);
  assert.equal(elsewhere.includes("NL00BNKA0000000001"), false);
  ```

  Rename the test "ben's data holds only ana+ben, and of ana's set only her account's key,
  owners and number".

- [ ] **Step 6: Run it to see it fail**
      `TZ=Europe/Amsterdam node --test server/src/handler.lens.test.ts`. Expected: FAIL, no
      `otherAccounts`.

- [ ] **Step 7: Send it**: in `server/src/data.ts`, `otherAccounts: otherAccountsOf(config,
person.key)` in the reply, after `accountNumbers`. Rewrite the comment above
      `accountNumbers` so it no longer says another person's account is not among them, and
      say what `otherAccounts` is for: naming a payment to or from another person's account.

- [ ] **Step 8: Run it to see it pass.** Same command. Expected: PASS.

- [ ] **Step 9: The docs.** In `docs/app.md`:
  - "The person's data": after `accountNumbers`, add `otherAccounts`: for each account outside
    the person's lenses whose owners each share an owner set with them, its key, its owners
    and its IBAN, compact; none for an account with no IBAN. Replace "another person's own
    account is not among them, so a payment into it keeps the counterparty's name and
    number" with: the two together let every screen name a payment to or from any of the
    household's accounts by its key. The IBAN already reached the person on those payments
    and in any rule that names it; the key and the owners are what is new.
  - "The server cuts the view before it leaves the server": add the one exception, the
    key, owners and number of the other accounts above, and nothing of their transactions,
    rules or overrides.
  - "Between own accounts": change "Another person's private account numbers still never
    reach them." to say they do now (`otherAccounts`), for naming only: an account of another
    owner set is never between own accounts.

- [ ] **Step 10: Commit**

  ```bash
  git add shared/src/categories/owner-sets.ts shared/src/categories/owner-sets.test.ts \
    server/src/data.ts server/src/handler.lens.test.ts docs/app.md
  git commit -m "feat(server): send the accounts of the people a person shares a set with"
  ```

### Task 2: The client's household lookup

**Files:**

- Create: `client/src/household.ts`, `client/src/household.test.ts`
- Modify: `client/src/api.ts`, `client/src/api.test.ts`
- Modify (add `otherAccounts: {}` to the `Data` they build): `client/src/data/store.test.ts`,
  `client/src/data/rows.test.ts`, `client/src/inbox/always.test.ts`,
  `client/src/categories/change.test.ts`, and any other test `npm run typecheck` names.

**Interfaces:**

- Consumes: `OtherAccount` from `@money/shared` (Task 1).
- Produces:

  ```ts
  // client/src/api.ts, in Data, after accountNumbers:
  otherAccounts: Record<string, OtherAccount>;

  // client/src/household.ts
  export type HouseholdAccount = { key: string; owners: string[]; number: string };
  // Every household account the browser has a number for, by compact number and by key.
  export type Household = {
    byNumber: ReadonlyMap<string, HouseholdAccount>;
    byKey: ReadonlyMap<string, HouseholdAccount>;
  };
  export const householdOf = (
    data: Pick<Data, "lenses" | "accountNumbers" | "otherAccounts">,
  ): Household;
  // The account with this number, written any way, or null for anyone else's.
  export const householdAccountOf = (number: string, household: Household): HouseholdAccount | null;
  // The account with this key, in any case, or null.
  export const householdAccountByKey = (key: string, household: Household): HouseholdAccount | null;
  ```

  An own account's owners are the members of the lens whose `accounts` hold it; none is a
  thrown `Error("an account number has no lens")`.

- [ ] **Step 1: Write the failing tests** in `household.test.ts`, with lenses `mila`
      (`bnka-personal`) and `mila+tom` (`bnka-joint`), `accountNumbers` for both, and
      `otherAccounts` `{ "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000003" } }`:
  - "own accounts are owned by their lens's members, other accounts by theirs":
    `householdAccountOf("NL00BNKA0000000002", h)` deep-equals
    `{ key: "bnka-joint", owners: ["mila", "tom"], number: "NL00BNKA0000000002" }`, and
    `householdAccountOf("NL00BNKA0000000003", h)?.owners` is `["tom"]`.
  - "a number is found however it is written": `"nl00 bnka 0000 0000 03"` finds `bnka-tom`;
    `"NL00BNKB0000000099"` is `null`.
  - "a key is found in any case": `householdAccountByKey("BNKA-Tom", h)?.number` is
    `"NL00BNKA0000000003"`; `"bnka-nobody"` is `null`.
  - "an own account in no lens is an error": `assert.throws` when `accountNumbers` names an
    account no lens holds.

  In `api.test.ts`: `emptyData` gains `otherAccounts: { b: { owners: ["ben"], number:
"NL00BNKA0000000002" } }`; "data parses a 200" asserts it arrives as sent; new tests "data
  with otherAccounts of the wrong shape is unavailable" (`{ b: { owners: "ben", number: "x" }
}`, `{ b: { owners: [], number: "x" } }`, `{ b: { owners: ["ben"] } }`) and "data without
  otherAccounts is unavailable".

- [ ] **Step 2: Run them to see them fail**
      `TZ=Europe/Amsterdam node --test client/src/household.test.ts client/src/api.test.ts`.
      Expected: FAIL.

- [ ] **Step 3: Implement** `household.ts`, and in `api.ts` add the field to `Data` and check
      it in `parseData`: a record whose every value is a record with a non-empty array of
      strings `owners` and a string `number`; otherwise `null`, as for `accountNumbers`.

- [ ] **Step 4: Add `otherAccounts: {}`** to each test's `Data` that `npm run typecheck`
      reports.

- [ ] **Step 5: Run** the two files, then `npm run typecheck`. Expected: PASS, no errors.

- [ ] **Step 6: Commit**

  ```bash
  git add client/src/household.ts client/src/household.test.ts client/src/api.ts \
    client/src/api.test.ts client/src
  git commit -m "feat(client): one lookup of every household account, the other person's too"
  ```

### Task 3: A rule names household accounts by key

**Files:**

- Modify: `client/src/rules/describe.ts`, `client/src/rules/describe.test.ts`
- Modify: `client/src/rules/form.ts`, `client/src/rules/form.test.ts`
- Modify: `client/src/rules/RuleEditor.tsx`, `client/src/rules/Rules.tsx`
- Modify: `client/src/transactions/TransactionSheet.tsx`, `client/src/transactions/Transactions.tsx`
  (pass `household` for the rule's words only; `accountNumbers` stays for `MoneyFlow` until
  Task 4)
- Modify: `client/src/copy.ts`, `docs/app.md` (`counterparty_accounts`)

**Interfaces:**

- Consumes: `Household`, `householdOf`, `householdAccountOf`, `householdAccountByKey` (Task 2).
- Produces:

  ```ts
  export const describeMatch = (match: Match, names: ReadonlyMap<string, string>, household: Household): string;
  export const formOf = (rule: Rule, household: Household): RuleForm | null;
  export const ruleOf = (form: RuleForm, id: string, accounts: readonly string[], household: Household, base?: Rule | null): Made;
  // TransactionSheet gains the prop `household: Household`.
  // copy.ts, in matchWords:
  ownedAccounts: (owners: readonly string[], keys: string) => string; // "Mila's bnka-mila", "our bnka-joint"
  ```

- [ ] **Step 1: Write the failing tests.** In `describe.test.ts`, replace `NUMBERS` with a
      `Household` from `householdOf` over lenses `mila` (`bnka-mila`, `NL00BNKA0000000011`),
      `mila+tom` (`bnka-joint-savings`, `NL00BNKA0000000019`) and other account `bnka-tom`
      (tom, `NL00BNKA0000000013`), plus `bnkb-mila` (`NL00BNKB0000000011`) in `mila`. Replace
      the last test with:

  ```ts
  test("household accounts are named by key under their owners, anyone else's as stored", () => {
    assert.equal(
      describeMatch(
        { counterparty_accounts: ["NL00 BNKA 0000 0000 19", "NL00BNKB0000000002"] },
        names,
        HOUSEHOLD,
      ),
      "counterparty account our bnka-joint-savings or NL00BNKB0000000002",
    );
    assert.equal(
      describeMatch(
        {
          counterparty_accounts: ["NL00BNKA0000000011", "NL00BNKA0000000013", "NL00BNKB0000000011"],
        },
        names,
        HOUSEHOLD,
      ),
      "counterparty account Mila's bnka-mila or bnkb-mila or Tom's bnka-tom",
    );
  });
  ```

  In `form.test.ts`, build `HOUSEHOLD` the same way in place of `NUMBERS`, pass it wherever
  `NUMBERS` was, and add "the other person's account is given by its key and shown by it":
  `ruleOf(form({ counterpartyAccounts: "BNKA-TOM, NL00BNKC0000000007" }), ID, accounts,
HOUSEHOLD)` gives `counterparty_accounts` `["NL00BNKA0000000013", "NL00BNKC0000000007"]`,
  and `formOf` of that rule gives `counterpartyAccounts` `"bnka-tom, NL00BNKC0000000007"`.

- [ ] **Step 2: Run them to see them fail**
      `TZ=Europe/Amsterdam node --test client/src/rules/describe.test.ts client/src/rules/form.test.ts`.
      Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `copy.ts`: `matchWords.ownedAccounts`: one owner gives `${Name}'s ${keys}`, the owner's key
    with a capital first letter (as `sheetCopy.owners` capitalises); several give
    `our ${keys}`. `rulesCopy.counterpartyAccountsHint` becomes "One or more, separated by
    commas. Any of the household's accounts can be given by its key."
  - `describe.ts`: household numbers are grouped by their owners, groups in the order their
    first number appears, each group's keys joined with `matchWords.or` and worded by
    `ownedAccounts`; a number of anyone else's stays in its place as stored; the items are
    joined with `matchWords.or`.
  - `form.ts`: the `Numbers` type goes; `accountsText` names by `householdAccountOf(...).key`,
    `numberOf` reads a key by `householdAccountByKey(...).number`; rewrite the comment above
    them for the household, not only the person's own accounts.
  - `RuleEditor.tsx` and `Rules.tsx`: `const household = useMemo(() => householdOf(store.data),
[store.data])`, passed where `accountNumbers` was.
  - `Transactions.tsx` computes `household` the same way and passes it to `TransactionSheet`,
    which uses it for `describeMatch`.

- [ ] **Step 4: Run** the two files, then `npm run typecheck`. Expected: PASS, no errors.

- [ ] **Step 5: The docs.** In `docs/app.md`, the `counterparty_accounts` bullet: the editor's
      field takes any household account by its key, the other person's included, and shows
      it by its key, as the rule's words do, under its owners ("Mila's bnka-mila", "our
      bnka-joint"); a number of anyone else's is shown as stored. Drop "each browser knows only
      its own person's keys", which is no longer so.

- [ ] **Step 6: Commit**

  ```bash
  git add client/src/rules client/src/transactions/TransactionSheet.tsx \
    client/src/transactions/Transactions.tsx client/src/copy.ts docs/app.md
  git commit -m "feat(client): a rule names every household account by its key, under its owners"
  ```

### Task 4: Transactions name the other person's accounts

**Files:**

- Modify: `client/src/transactions/flow.ts`, `client/src/transactions/flow.test.ts`
- Modify: `client/src/transactions/query.ts`, `client/src/transactions/query.test.ts`
- Modify: `client/src/transactions/RowList.tsx`, `MoneyFlow.tsx`, `TransactionSheet.tsx`,
  `Transactions.tsx`
- Modify: `docs/app.md` (the Transactions screen)

**Interfaces:**

- Consumes: `Household`, `HouseholdAccount`, `householdAccountOf` (Task 2).
- Produces (and removes `ownKeyOf` and `ownAccountOf`, whose callers all move here or moved in
  Task 3):

  ```ts
  // The household account a transaction's counterparty account is, or null for anyone else's, or none.
  export const counterpartyAccountOf = (t: Transaction, household: Household): HouseholdAccount | null;
  export const flowOf = (t: Transaction, lenses: readonly OwnerSet[], household: Household): Flow;
  export const query = (rows: readonly Row[], filters: Filters, sort: Sort, household: Household): Row[];
  // RowList, MoneyFlow and TransactionSheet take `household: Household` in place of `accountNumbers`.
  ```

- [ ] **Step 1: Write the failing tests.** In `flow.test.ts`, build a `Household` from the
      file's `lenses` and `numbers` plus other account `bnka-tom` (tom, `NL00BNKA0000000003`),
      pass it where `numbers` was, replace the `ownAccountOf` test with the same three cases
      for `counterpartyAccountOf(...)?.key`, and add:

  ```ts
  test("money from the other person's account comes from it, named by its key with its owner", () => {
    const flow = flowOf(
      tx({ account: "bnka-joint", amount: 1450, counterparty_account: "NL00BNKA0000000003" }),
      lenses,
      household,
    );
    assert.deepEqual(flow.from, { kind: "household", account: "bnka-tom", owners: ["tom"] });
  });
  ```

  In `query.test.ts`, pass a `Household` where the person's numbers were, and add "search
  finds the other person's account by its key": a row whose `counterparty_account` is that
  account's number, written with spaces, is found by the search `"BNKA-TOM"`.

- [ ] **Step 2: Run them to see them fail**
      `TZ=Europe/Amsterdam node --test client/src/transactions/flow.test.ts client/src/transactions/query.test.ts`.
      Expected: FAIL.

- [ ] **Step 3: Implement.** `flowOf`'s counterparty is the household party
      `{ kind: "household", account: key, owners }` straight from the `HouseholdAccount`, no
      longer through the lenses. `RowList` names a household counterparty by its key, in the
      own weight, as it does the person's own today. The search's key test uses
      `counterpartyAccountOf`. Thread `household` from `Transactions.tsx` through `query`,
      `RowList`, `TransactionSheet` and `MoneyFlow`; `accountNumbers` leaves all four. Update
      the comments that say "the person's own" where the household is now meant.

- [ ] **Step 4: Run** the two files, then `npm run typecheck`, `npm run lint`. Expected: PASS,
      no errors, and `grep -rn "ownKeyOf\|ownAccountOf" client/src` finds nothing.

- [ ] **Step 5: The docs.** In `docs/app.md`, the Transactions bullet: a counterparty account
      that is any of the household's accounts, the other person's included, is named by its
      key in the account's weight; the search finds it by its key; the sheet's flow names it
      by its key with its owners, in place of "one of the person's own accounts, which is then
      named as theirs".

- [ ] **Step 6: Commit**

  ```bash
  git add client/src/transactions docs/app.md
  git commit -m "feat(client): transactions name the other person's accounts by key"
  ```

### Finishing slice 1

- [ ] Full suite on the branch: `npm run typecheck && npm run lint && npm run format:check && npm test`.
- [ ] Check it by hand with `npm run dev`, logged in as the fixtures' Tom: a rule or a
      transaction that names one of Mila's private accounts shows its key, never its IBAN.
      (The fixtures give Tom no private account, so Mila sees nothing new; no fixture change
      in this slice.)
- [ ] The spec gets no rewrite; if the code departed from it, a closing section says what
      moved, and `docs/app.md` already says what was built.

## Slices 2 and 3: the Rules screen in three tabs, and the address

**Goal:** the Rules screen shows one tab at a time (Between us › Common › Date ranges), with
the chosen rule read and edited beside the list on a laptop and in a sheet on a phone; two
Common rules that match the same transaction are flagged; a rule links to its transactions
and a transaction to its rule; the address names the screen, the tab and the rule, and
nothing else.

**Architecture:** a rule's tab is worked out from it (`data/bands.ts`), and every rule edit
returns the stored list in the tabs' bands, so nothing changes on the server or in the file.
Overlaps are worked out in `shared` over compiled rules, once per store, and drive the menu's
dot, the Common tab, the rows and the panel. The screen is rebuilt around a panel that both
reads and edits a rule, shared with the phone's sheet. Slice 3 makes the router read a place
(screen, tab, rule) from the address, and adds a rule filter to Transactions.

**Spec:** the same spec, sections "Slice 2", "Slice 3", "Calls made" and "When it ships".

### Global Constraints (slices 2 and 3)

- Every constraint of slice 1 above still binds.
- **Tabs, exact words:** "Between us", "Common", "Date ranges", in that order, `›` between them
  (`aria-hidden`), in a group labelled as the order they are checked in. Their lines:
  - Between us: "Checked first, in this order. Then Common, then Date ranges."
  - Common: "Checked after Between us. Each should take transactions no other rule here
    matches."
  - Date ranges: "Checked last. On their days, each takes over the categories it names, or
    everything when it names none."
- **A rule's tab:** a `date_from` or `date_to` makes it a Date range. Otherwise a counterparty
  account that is a household account (`householdAccountOf`) makes it Between us. Otherwise
  it is Common.
- **Bands:** the stored list is Date ranges, then Between us, then Common; within a band the
  stored order stands; every save writes the list in that order.
- **Placing a new rule:** a Date range first of all, a Between us rule at the end of its band,
  a Common rule at the end of the list. A rule whose edit changes its tab moves to where a new
  one of that tab would go.
- **The address holds places and rule ids only:** `/rules`, `/rules/<tab>`,
  `/rules/<tab>/<rule id>` with tab `between-us`, `common` or `date-ranges`, and
  `/transactions?rule=<rule id>`. Never search text, amounts, dates, accounts or categories.
- **History:** a move to another screen, by the menu or a link, is a new entry. A sheet or an
  edit is a layer, and Back closes it. A tab, the rule chosen on a laptop, and the rule chip
  cleared replace the current entry.
- **The calm look** (`docs/visual-design.md`, `client/src/styles/tokens.css`): no red or green;
  the signal dot only for what needs a hand; the Braun-calculator keys and panels of the
  existing screens. The panel beside the list appears when the screen is at least `52em`
  wide, the width at which Transactions turns its rows into a table; below it, a sheet.
- React has no hooks linter here: keep the rules of hooks by hand. `inert` is a boolean
  attribute in React 19.
- The mock-ups of the household's canvas (page "Rules: B in detail") are a guide to the look.
  Where they and the spec differ, the spec wins.

### Review Focus (slices 2 and 3)

- **Today's stored list is not in band order.** The household's file was written before the
  bands, so the tabs read it correctly as stored, and the first save sorts it, with the moves
  in its preview. (Task 6 test: an unsorted list comes back in bands after any edit.)
- **A rule with dates and a household counterparty account** is a Date range: the dates win.
  (Task 6 test.)
- **An address naming a rule that is gone, or in another lens**, opens the right place without
  an error. A gone rule gives the tab with nothing named; another lens's rule gives that lens.
  (Task 12 tests, `placeOf` and the Rules screen's resolution.)
- **The other person changes or deletes the open rule** while it is read or edited. The panel
  says so, as today's editor does, and a deleted rule's panel falls back to the tab's first
  rule. (Task 10.)
- **Overlaps that only transactions set by hand show** still count, since the overlap is in the
  rules. (Task 7 test.)

---

### Task 5: Overlaps between rules, in shared

**Files:**

- Create: `shared/src/categories/overlaps.ts`, `shared/src/categories/overlaps.test.ts`
- Modify: `shared/src/categories/categorise.ts` (export `compile`, `compiledMatches`,
  `textsOf` and the types `CompiledRule` and `Clean` for the package's own use; the index does
  not export them), `shared/src/index.ts` (export `overlapsOf` and `Overlap`)

**Interfaces:**

- Produces:

  ```ts
  export type Overlap = { first: string; second: string; transactions: Transaction[] };
  export const overlapsWith: (
    clean: (text: string) => string,
  ) => (rules: readonly Rule[], transactions: readonly Transaction[]) => Overlap[];
  export const overlapsOf: (
    rules: readonly Rule[],
    transactions: readonly Transaction[],
  ) => Overlap[];
  ```

  `first` is the rule earlier in `rules`, which keeps the transactions when both are in one
  ruleset. A transaction is shared when it matches both rules by every condition but
  `takes_from` (`compiledMatches`). Each rule is compiled once and each transaction's texts
  cleaned at most once. Pairs come in the order of `first`'s index, then `second`'s;
  transactions in the order given; pairs that share none are left out.

- [ ] **Step 1: Write the failing tests** in `overlaps.test.ts`, with small `Transaction`s and
      `Rule`s built as `categorise.test.ts` builds them:
  - "two rules that match one transaction overlap on it":
    `[{ first: "r1", second: "r2", transactions: [t] }]`.
  - "rules that share no transaction do not overlap": `[]`.
  - "the earlier rule in the list comes first": the list `[r2, r1]` gives `first: "r2"`.
  - "three rules that match one transaction make three pairs": `r1/r2`, `r1/r3`, `r2/r3`, in
    that order.
  - "a condition that fails keeps the transaction out": `r1` money out, `r2` no direction, `t`
    money in, gives `[]`.
  - "takes over is not a condition here": a rule with `takes_from` and no dates still overlaps
    a plain rule on the same counterparty.
  - "each phrase and each text is cleaned once": a counting `clean` given to `overlapsWith`,
    3 rules of one phrase each and 4 transactions, is called at most `3 + 4 * 2` times.
- [ ] **Step 2:** `TZ=Europe/Amsterdam node --test shared/src/categories/overlaps.test.ts`
      fails: no module.
- [ ] **Step 3: Implement**: one pass over the transactions; for each, the indices of the rules
      that match, and the transaction added to every pair of them.
- [ ] **Step 4:** the test passes; `npm run typecheck` is clean.
- [ ] **Step 5: Commit** `feat(shared): the transactions two rules both match`.

### Task 6: Tabs and bands, and every rule edit in band order

**Files:**

- Create: `client/src/data/bands.ts`, `client/src/data/bands.test.ts`
- Modify: `client/src/data/edits.ts` and its test (the new `RuleEdit` and `applyRuleEdit`),
  `client/src/rules/change.ts` (`Lens` gains `household`; `rulePreview` passes it on),
  `client/src/rules/use-rule-save.ts` (builds `household` with `householdOf(store.data)`,
  memoised), `client/src/rules/RuleEditor.tsx` (`append` becomes `add`),
  `client/src/inbox/always.ts` (`append` becomes `add`),
  `client/src/transactions/dated-rule.ts` and `DatedRuleSheet.tsx` (`prepend` becomes `add`),
  `client/src/rules/Rules.tsx` and `RuleItem.tsx` (▲ and ▼ go), `client/src/rules/MovePreview.tsx`
  (deleted), `client/src/copy.ts` (the move words go), `docs/app.md` ("Rules are an ordered
  list"; the Rules screen's "Moving is with ▲ and ▼"), and every test that builds a `RuleEdit`
  or calls `applyRuleEdit`.

**Interfaces:**

- Consumes: `householdAccountOf`, `Household` (`client/src/household.ts`).
- Produces:

  ```ts
  // data/bands.ts
  export type Tab = "between-us" | "common" | "date-ranges";
  // As shown, the order the rules are checked in.
  export const TABS: readonly Tab[] = ["between-us", "common", "date-ranges"];
  export const tabOf = (rule: Rule, household: Household): Tab;
  // Stable: date-ranges, then between-us, then common.
  export const inBands = (rules: readonly Rule[], household: Household): Rule[];
  // data/edits.ts
  // checked: the 0-based place among Between us, for a Between us rule only.
  export type RuleEdit =
    | { kind: "add"; rule: Rule; checked?: number }
    | { kind: "replace"; rule: Rule; checked?: number }
    | { kind: "remove"; id: string };
  export const applyRuleEdit = (
    rules: readonly Rule[],
    edit: RuleEdit,
    household: Household,
  ): Rule[] | null;
  ```

  `applyRuleEdit` always returns the list in bands. `add`: a Date range first of all; any
  other rule added at the end, so the bands put a Between us rule at the end of its band.
  `replace`: a rule whose tab is unchanged keeps its place; a rule whose tab changes is removed
  and added as new. On either, `checked` puts a Between us rule at that place in its band.
  `remove` as today. Null for an id that is not there, or an add of one that is. The `move`,
  `append` and `prepend` kinds are gone.

- [ ] **Step 1: Write the failing tests.** In `bands.test.ts`, with a household built by
      `householdOf` as `household.test.ts` does:
  - "a rule with a from or a to date is a Date range": `date_from` alone, and `date_to` alone,
    give `"date-ranges"`.
  - "dates win over a household account": a rule with both gives `"date-ranges"`.
  - "a household counterparty account makes Between us, however the number is written": an own
    number spaced and in lower case gives `"between-us"`.
  - "anything else is Common": a stranger's number only, a phrase only, nothing at all, each
    `"common"`.
  - "the bands keep the stored order within each": `[c1, b1, d1, c2, b2]` gives
    `[d1, b1, b2, c1, c2]`.

  In `edits.test.ts`: "a new Date range goes first"; "a new Between us rule goes at the end of
  its band" (before the first Common); "a new Common rule goes last"; "a rule that becomes a
  Date range moves first"; "a Between us rule moves to the place checked" (`checked: 0` makes
  it first of Between us); "a replaced rule keeps its place"; "an edit of an unsorted list
  returns it in bands"; "an unknown id is null" (replace and remove); "adding an id already
  there is null".

- [ ] **Step 2:** `TZ=Europe/Amsterdam node --test client/src/data/bands.test.ts client/src/data/edits.test.ts` fails.
- [ ] **Step 3: Implement** `bands.ts` and the new `applyRuleEdit`, then every caller: the
      inbox's Always and the dated rule pass `householdOf(store.data)`; Rules.tsx keeps its list
      for now, without ▲, ▼, the move's preview or `focusMoved`; `RuleItem` loses `last`,
      `saving` and `onMove`.
- [ ] **Step 4: docs/app.md.** "Rules are an ordered list": the order is Date ranges, then
      Between us, then Common, worked out from each rule; Between us keeps the household's
      order, and exceptions are made there, never in Common; every save writes the list in that
      order, so the first save sorts an older list, its moves in the preview. The Rules bullet:
      ▲ and ▼ are gone; where a new rule goes.
- [ ] **Step 5:** focused tests, then the four checks.
- [ ] **Step 6: Commit** `feat(client): a rule's tab is worked out from it, and every save keeps the bands`.

### Task 7: Overlaps in the lens, in the menu

**Files:**

- Create: `client/src/rules/overlaps.ts`, `client/src/rules/overlaps.test.ts`
- Modify: `client/src/app/Menu.tsx` (Rules gets a signal dot and count, as the Inbox does),
  `client/src/app/App.tsx` (passes the count), `client/src/copy.ts`

**Interfaces:**

- Consumes: `overlapsOf`, `Overlap` (`@money/shared`, Task 5); `tabOf` (Task 6); `rowsOf`
  (`client/src/data/rows.ts`).
- Produces:

  ```ts
  // The lens's Common rules that share transactions, over every transaction of the lens,
  // those set by hand included. Worked out once per store and lens: the same store and lens
  // key give the same array.
  export const commonOverlaps = (store: Store, lens: OwnerSet): Overlap[];
  // One rule's overlaps: the other rule, whether this one comes first and keeps them, and
  // the transactions.
  export type RuleOverlap = { other: string; keeps: boolean; transactions: Transaction[] };
  export const overlapsOfRule = (overlaps: readonly Overlap[], ruleId: string): RuleOverlap[];
  ```

  The menu gains the prop `rulesOverlapping: number | null` and shows "Rules ● n" when n is
  above nought, laid out as the Inbox's count is, with words for a screen reader in `copy.ts`.

- [ ] **Step 1: Write the failing tests**: "only Common rules are compared" (a Between us rule
      and a Common rule that match one transaction make no overlap, nor do two Date ranges); "a
      transaction set by hand still counts" (an override on it; both Common rules match it);
      "the same store and lens give the same answer" (`commonOverlaps(s, l) === commonOverlaps(s, l)`);
      "a rule's overlaps say which keeps them" (`overlapsOfRule` for the first gives
      `keeps: true`, for the second `keeps: false`).
- [ ] **Step 2:** they fail. **Step 3:** implement, with a one-entry memo keyed on the store
      object and the lens key. **Step 4:** they pass; the four checks.
- [ ] **Step 5: Commit** `feat(client): the menu counts the Common rules that overlap`.

### Task 8: The screen in three tabs, and a rule read beside the list

**Files:**

- Create: `client/src/rules/conditions.ts` and its test (a rule's conditions as rows),
  `client/src/rules/lists.ts` and its test (each tab's rules), `client/src/rules/RuleTabs.tsx`,
  `client/src/rules/RuleList.tsx` (the three lists), `client/src/rules/RulePanel.tsx` (what a
  rule reads as, for the panel and the sheet), `client/src/ui/wide.ts` (a hook,
  `useWide(ref, em)`, over a `ResizeObserver`)
- Modify: `client/src/rules/Rules.tsx` (rewritten), `client/src/rules/Rules.module.css`,
  `client/src/copy.ts`, `docs/app.md` (the Rules bullet), `docs/visual-design.md` (a panel
  beside a list, and the tabs, where it describes layout)
- Delete: `ByCategory.tsx` and `byCategory` in `change.ts`; `RuleItem.tsx`, its
  `categoryLabel` moving to `client/src/rules/category-label.ts`

**Interfaces:**

- Consumes: `tabOf`, `TABS`, `Tab` (Task 6); `commonOverlaps`, `overlapsOfRule` (Task 7);
  `ruleStats` (`stats.ts`, unchanged); `describeMatch`; `householdOf`.
- Produces:

  ```ts
  // conditions.ts. In the editor's order: counterparty, description, money in or out,
  // counterparty account (household accounts under their owners), accounts, amount, dates,
  // takes over. A label and its value each; the category is not among them.
  export type Condition =
    | "counterparty"
    | "description"
    | "direction"
    | "counterpartyAccounts"
    | "accounts"
    | "amount"
    | "dates"
    | "takesFrom";
  export const CONDITION_ORDER: readonly Condition[];
  export const conditionsOf = (
    match: Match,
    names: ReadonlyMap<string, string>,
    household: Household,
  ): { condition: Condition; label: string; value: string }[];
  // lists.ts
  export type CommonSort = "category" | "counterparty" | "takes";
  // In stored order.
  export const rulesOfTab = (rules: readonly Rule[], tab: Tab, household: Household): Rule[];
  export const commonView = (
    rules: readonly Rule[],
    query: string,
    sort: CommonSort,
    look: {
      nameOf: (rule: Rule) => string;
      wordsOf: (rule: Rule) => string;
      categoryNameOf: (rule: Rule) => string;
      takesOf: (rule: Rule) => number;
    },
  ) => Rule[];
  // By date_from, or date_to when there is none, newest first; ties in stored order.
  export const newestFirst = (rules: readonly Rule[]) => Rule[];
  // The n newest rows this rule categorised, newest first.
  export const latestTaken = (rows: readonly Row[], ruleId: string, n: number) => Row[];
  ```

  The screen keeps the open tab (Common at first), the chosen rule (on a laptop the tab's
  first when none is), and Common's search and sort as local state, until Task 12 puts the
  tab and the rule in the address.

- [ ] **Step 1: Write the failing tests** for the pure parts. conditions: a rule with phrases,
      a household account and an amount gives rows in `CONDITION_ORDER`, the counterparty
      account's value "Mila's bnka-mila or our bnka-joint" (slice 1's words). `commonView`:
      search finds a rule by its name, its words or its category's name, in any case; sort by
      category (category name, then the rule's name), by counterparty (the first phrase or
      pattern; rules with none last), by takes (most first). `newestFirst`: a rule from 2025
      before one from 2024; one with only a to date placed by it. `latestTaken`: the four
      newest rows whose `why` is this rule, newest first.
- [ ] **Step 2:** they fail. **Step 3:** implement the pure parts; they pass.
- [ ] **Step 4: Build the screen**, as the spec's "The lists" and "Reading a rule" describe:
      the tabs with their counts and lines, the Common key carrying the signal dot when any of
      its rules overlap; Between us numbered, in stored order; Common with a search field and a
      sort select, columns category, when (the rule's words) and takes, an overlap a second
      line in the row ("Also matched by <other>: n"); Date ranges newest first with name,
      dates, any other conditions in words, category and takes. On a laptop (`useWide` true at
      `52em`) the chosen row is ringed and `RulePanel` sits beside the list; on a phone each
      list is two-line rows and a tap opens `RulePanel` in a `Sheet`. `RulePanel`, top to
      bottom: the tab, and for Between us "checked second of three"; the name, or the
      category's name when it has none; Edit; the conditions as label and value, then the
      category; "Takes n · n set by hand instead"; in Common, each overlap, with which comes
      first and keeps them, "Show the n" (a list of them in the panel) and "Open <other>"
      (choosing that rule); in Between us and Date ranges, today's line for a rule that takes
      none; "The latest it takes" (date, counterparty, amount, money in in its colour). Edit
      and "Add a rule" open today's `RuleEditor` sheet until Task 10. The line "n transactions
      are uncategorised" stays at the end. `/rules#<id>` still chooses that rule, its tab
      opened.
- [ ] **Step 5: Docs.** `docs/app.md`'s Rules bullet: the tabs and their lists, the panel and
      the phone's sheet, overlaps, and that the view by category is gone.
      `docs/visual-design.md`: the panel beside a list, and the tabs.
- [ ] **Step 6:** the four checks.
- [ ] **Step 7: Commit** `feat(client): the Rules screen in three tabs, a rule read beside the list`.

### Task 9: The editor's fields, as a model

**Files:**

- Modify: `client/src/rules/form.ts`, `client/src/rules/form.test.ts`

**Interfaces:**

- Consumes: `Condition`, `CONDITION_ORDER` (Task 8); `Tab` (Task 6); `defaultTakesFrom`
  (`client/src/transactions/dated-rule.ts`, Day to day and Uncategorised); `Household`,
  `HouseholdAccount`.
- Produces:

  ```ts
  // RuleForm: `counterpartyAccounts: string` gives way to
  //   counterpartyTicks: string[]   the compact numbers of the household accounts ticked
  //   counterpartyOthers: string    other numbers, separated by commas, as stored
  // Those with a value, in CONDITION_ORDER.
  export const conditionsShown = (form: RuleForm): Condition[];
  // between-us: shown ["counterpartyAccounts"]; common: ["counterparty"];
  // date-ranges: ["dates", "takesFrom"], takesFrom = defaultTakesFrom(categories).
  export const shapedFor = (
    tab: Tab,
    categories: readonly Category[],
  ): { form: RuleForm; shown: Condition[] };
  export type OwnerGroup = { owners: string[]; accounts: HouseholdAccount[] };
  // One owner before several, then by the owners joined; accounts by key.
  export const ownerGroups = (household: Household): OwnerGroup[];
  ```

  `formOf` ticks a household number and keeps anything else, as stored, in the others field.
  `ruleOf` gives the ticked numbers in their stored order, then newly ticked ones in the
  groups' order, then the others; a key typed among the others still becomes its number; when
  the ticks and the others are as opened, the stored numbers stay exactly as stored.
  `heldAsIs` keeps its meaning for the others field.

- [ ] **Step 1: Write the failing tests**: "a household number is ticked and a stranger's is
      kept as other"; "ticking the other person's account writes its number"; "numbers left as
      they were stay exactly as stored" (a spaced one included); "a key typed among the others
      becomes its number"; "the conditions shown are those with a value"; "each tab shapes a new
      rule" (the three shapes above); "owner groups put one owner before several". Every
      existing form test that used `counterpartyAccounts` moves to the new fields with the same
      expectations.
- [ ] **Step 2:** they fail. **Step 3:** implement; today's `RuleEditor`/`MoreFields` keep
      compiling, `MoreFields` given the others field only, until Task 10. **Step 4:** tests and
      the four checks.
- [ ] **Step 5: Commit** `feat(client): the rule form holds ticked accounts and the conditions shown`.

### Task 10: Editing a rule where it is read

**Files:**

- Create: `client/src/rules/RuleEdit.tsx` (the editor, as the panel's or sheet's content),
  `client/src/rules/ConditionFields.tsx`, `client/src/rules/AccountTicks.tsx`
- Modify: `Rules.tsx`, `RulePanel.tsx`, `Rules.module.css`, `copy.ts`,
  `client/src/rules/overlaps.ts` (the warning before saving) and its test, `docs/app.md` (the
  Rules bullet, editing)
- Delete: `RuleEditor.tsx`, `RuleFields.tsx`, `MoreFields.tsx`, what they held moving into the
  new files (`FieldProblem`, `Meanwhile` and `Preview` stay in use)

**Interfaces:**

- Consumes: Tasks 6 to 9; `useBackCloses` (`client/src/ui/backCloses.ts`); `useRuleSave`.
- Produces:

  ```ts
  // overlaps.ts: the Common rules a rule would share transactions with, once the edit is made.
  export const overlapsAfter = (
    rulesAfter: readonly Rule[],
    transactions: readonly Transaction[],
    household: Household,
    ruleId: string,
  ): RuleOverlap[];
  ```

  As the spec's "Editing a rule" says: Edit turns the panel or sheet into the editor, the same
  rows in the same places, Cancel and Save where Edit was. Name always; then the conditions
  shown, and "Add a condition" offering the rest; the category always. Phrases are a text area
  that grows, with its Regular expression tick. The counterparty account is `AccountTicks`
  from `ownerGroups`, then the others field. Checked, a select of first … nth of n, for a
  Between us rule only (a new one too, last by default), sent as the edit's `checked`. "What changes" is today's preview in
  place of the latest it takes, and says, when `overlapsAfter` finds a rule, which one comes
  first and that both will show as needing a hand; saving is not refused. "Delete this rule" is
  last, and leads to today's delete preview. While editing, the list and the tabs are dimmed and
  `inert`; Escape cancels; the edit is a layer, so Back cancels
  (`useBackCloses(editing, cancel)`). "Add a rule" opens the editor shaped for the open tab
  (`shapedFor`), its header saying which tab the rule will go in, worked out with `tabOf` as the
  fields change. Kept from today: the other person's newer version (`Meanwhile`) and "Apply
  again"; each field's problem after a first Save, focus moving to the first; a rule the fields
  cannot hold, shown in words and still deletable. A rule the other person deletes while open:
  the panel says it is no longer there, and on a laptop the tab's first rule is chosen.

- [ ] **Step 1: Write the failing test** for `overlapsAfter`: "a rule that would match what
      another Common rule takes is warned of, with the one that keeps them". It passes once
      implemented.
- [ ] **Step 2: Build the editor** as above, removing the old sheet editor.
- [ ] **Step 3: docs/app.md**, the Rules bullet on editing: in the panel or the sheet, "Add a
      condition", the ticks, Checked, the overlap warning, Back and Escape cancel.
- [ ] **Step 4:** the four checks. **Step 5: Commit** `feat(client): a rule is edited where it is read`.

### Task 11: The fixtures follow the household's shape

**Files:**

- Modify: `fixtures/app-data/rules/mila.json`, `fixtures/app-data/rules/mila+tom.json`

- [ ] **Step 1:** "Going out, from 2024" (`mila.json`) loses `date_from`, `date_to` and
      `takes_from`; "Restaurants and takeaway, from 2023" (`mila+tom.json`) loses `date_from`
      and `takes_from`. Both are renamed without the year, so they read as Common.
- [ ] **Step 2:** `mila+tom.json` gains two trips as Date ranges: a name, `date_from` and
      `date_to` about a week apart within the fixture archive's years, `takes_from` the Day to
      day categories and `uncategorised`, category `c-holiday01`, first in the list as the bands
      require. Invented, generic names, such as "A week away, May 2025".
- [ ] **Step 3:** `npm test`; any test that reads `fixtures/app-data` passes or is updated to
      the new shape. Commit `chore(fixtures): the synthetic rules follow the tabs`.

### Task 12: The address names the place

**Files:**

- Modify: `client/src/router.ts` and `client/src/router.test.ts`; `client/src/app/App.tsx`
  and `client/src/app/screen.ts`; `client/src/ui/layers.ts`, `ui/backCloses.ts` and their tests,
  `ui/Sheet.tsx` (a layer may carry its own address); `client/src/rules/Rules.tsx` (the tab and
  the chosen rule from the place); `client/src/transactions/Transactions.tsx` ("Open the rule
  that set it" goes to the rule's place); `docs/app.md` (the router, the history and Back)

**Interfaces:**

- Consumes: `Tab`, `TABS`, `tabOf` (Task 6).
- Produces:

  ```ts
  export type Place =
    // tab null: the rule's own tab, or Common.
    | { screen: "rules"; tab: Tab | null; rule: string | null }
    | { screen: "transactions"; rule: string | null }
    | { screen: "inbox" | "categories" | "settings" };
  export const placeOf = (pathname: string, search: string, hash: string): Place;
  export const urlOf = (place: Place): string;
  // ScreenProps gains:
  //   place: Place;
  //   navigate: (place: Place) => void;  // a new entry, as the menu makes
  //   replace: (place: Place) => void;   // the current entry, history.state kept
  //   showLens: (key: string) => void;   // for a rule of another of the person's lenses
  // useBackCloses(open, onBack, url?: string): the layer's entry carries `url` when given;
  // Sheet gains `url?: string` and passes it on.
  ```

  `placeOf` reads the first segment as the screen, and anything unknown is the inbox. `/rules`
  is `{rules, null, null}`; `/rules/<tab>` that tab; `/rules/<tab>/<id>` that tab and rule; an
  unknown tab is `{rules, null, null}`; `/rules#<id>` is `{rules, null, id}`;
  `/transactions?rule=<id>` that rule, every other query parameter ignored. `urlOf` inverts it,
  ids through `encodeURIComponent`; a rules place with a rule and no tab is written under
  `common`. The Rules screen resolves its place against the lens: a rule in the lens opens its
  own tab with the rule chosen, replacing the address if its tab was wrong or missing; a rule in
  another of the person's lenses calls `showLens`; a rule in none gives the tab with nothing
  named. A tab click and a laptop's choice of a rule `replace`; on a phone the rule's sheet is a
  layer whose entry is `/rules/<tab>/<id>`, so Back returns to the tab's own address.
  `/rules#<id>` is no longer made by anything.

- [ ] **Step 1: Write the failing tests**: `router.test.ts`, every form above both ways,
      including an id with a `/` in it, an unknown tab, and a query holding more than `rule`;
      `layers.test.ts`, "a layer opened with an address pushes that address".
- [ ] **Step 2:** they fail. **Step 3:** implement, App's `popstate` included (it sets the place
      from `location`). **Step 4:** tests and the four checks.
- [ ] **Step 5: Docs.** `docs/app.md`'s router and history bullets: the addresses, what replaces
      and what adds an entry, and that nothing typed reaches the address.
- [ ] **Step 6: Commit** `feat(client): the address names the screen, the tab and the rule`.

### Task 13: From a rule into Transactions, and back

**Files:**

- Modify: `client/src/transactions/query.ts` and its test (`Filters.rule`),
  `client/src/transactions/remembered.ts` and its test, `client/src/transactions/Transactions.tsx`
  (the chip; arriving from a rule), `client/src/rules/RulePanel.tsx` ("Show all n in
  Transactions"), `client/src/copy.ts`, `docs/app.md` (the Transactions screen's rule filter)

**Interfaces:**

- Consumes: `Place`, `navigate`, `replace` (Task 12).
- Produces: `Filters` gains `rule: string | null` (null in `EMPTY_FILTERS`); `query` keeps only
  the rows whose `categorised.why` is `{ kind: "rule", ruleId: rule }`. The remembered view keeps
  `rule`; a remembered or arriving rule that is not in the lens is dropped. Arriving at
  `/transactions?rule=<id>` replaces the kept view: every account of the lens, no other filter,
  the rule's chip, so the count is the panel's n. The chip reads "Rule: <name, or its
  category>", with a clear key that drops the filter and `replace`s the place with
  `/transactions`; it is not offered in the filter panel. "Show all n in Transactions" in
  `RulePanel` calls `navigate({ screen: "transactions", rule })`.

- [ ] **Step 1: Write the failing tests**: query, "a rule filter keeps what that rule
      categorised" (rows set by hand, or by another rule, are left out); remembered, "a view
      with a rule is kept and read back" and "a remembered rule of a rule now gone is dropped".
- [ ] **Step 2:** they fail. **Step 3:** implement. **Step 4:** tests and the four checks.
- [ ] **Step 5: Docs.** The Transactions bullet gains the rule filter.
- [ ] **Step 6: Commit** `feat(client): a rule's transactions in one step, and its place from a transaction`.

### Task 14: An older order put right in one step

Runs after Task 10, which builds the "What changes" preview this task reuses, and before Task
11, whose fixtures are already in bands. The household asked for it on 2026-12-14, in place of
the spec's "put right by the next save, not by a step of its own": a list with many Date
ranges far below the Common rules would otherwise wait for one unrelated save, such as
"Always" in the inbox, whose preview would suddenly list every trip's transactions. Any save
still writes the bands, as before; this adds a deliberate way to do it first.

**Files:**

- Modify: `client/src/data/bands.ts` and its test (`inBandOrder`), `client/src/data/edits.ts`
  and its test (the `order` edit), `client/src/rules/change.ts` and its test,
  `client/src/rules/Rules.tsx` (the line and the sheet), `client/src/rules/Rules.module.css`,
  `client/src/copy.ts`, `client/src/inbox/always.ts`'s test and
  `client/src/transactions/dated-rule.ts`'s test (the first save's moves, below), `docs/app.md`
  ("Rules are an ordered list" and the Rules bullet)

**Interfaces:**

- Consumes: `inBands`, `Household` (Task 6); `applyRuleEdit`, `rulePreview`, `useRuleSave`;
  the editor's "What changes" preview (Task 10).
- Produces:

  ```ts
  // bands.ts. True when the stored list already reads Date ranges, Between us, Common.
  export const inBandOrder = (rules: readonly Rule[], household: Household): boolean;
  // edits.ts: RuleEdit gains
  //   | { kind: "order" }
  // which returns inBands(rules, household) and is never null.
  ```

  When the lens's stored list is not `inBandOrder`, the Rules screen shows one line above the
  tabs, on every tab: "These rules are stored in an older order, not the order the tabs
  describe." with a key "Put in order". The key opens a `Sheet` (a layer: Back and Escape close
  it), titled "Put the rules in order", with the line "Date ranges first, then Between us, then
  Common. Each keeps its place within its tab.", then the same "What changes" the editor shows
  (the rules that move, and every transaction whose category changes), then "Cancel" and "Put
  in order". Saving goes through `useRuleSave` like any edit, so a newer version from the other
  person is handled as the editor handles it; the order edit applied to their list is still the
  bands. Once saved, the line is gone. No signal dot: it is a one-time step, not something that
  keeps needing a hand.

- [ ] **Step 1: Write the failing tests:**
  - bands: "a list in bands is in band order", and "a Common rule above a Date range is not".
  - edits: "putting in order returns the bands and nothing else changes": the same rule
    objects, in band order.
  - change (`rulePreview`): "putting an older list in order shows what moves and what changes".
    A Common rule for a shop above a Date range that takes over that shop's category: after the
    order edit, the moves list the Date range, and a transaction on its days moves from the
    shop's category to the Date range's. On a list already in order the preview is `same`.
  - always and dated-rule, from the Task 6 review: "a first save on an older list shows the
    moves of putting it in order". With an unsorted list, the preview of "Always" (and of the
    dated rule) lists the rules that move.
- [ ] **Step 2:** they fail. **Step 3:** implement. **Step 4:** tests and the four checks.
- [ ] **Step 5: Check it in a browser** with `npm run dev`. Until Task 11, Mila's fixture rules
      are not in band order (two dated shop rules sit below the Common ones), so the line shows
      as the fixtures come: open it, read what changes, put them in order, and see the line go.
- [ ] **Step 6: Docs.** `docs/app.md`: an older list is put in order by "Put in order" on the
      Rules screen, or by any save; both show what changes first.
- [ ] **Step 7: Commit** `feat(client): an older order is put right in one step`.

### Finishing slices 2 and 3

- [ ] Full suite on the branch.
- [ ] Check it by hand with `npm run dev`, as Mila and as Tom: the three tabs, Common's
      overlaps if any, reading and editing on a wide window and in a narrow one as a sheet, Back
      closing an edit and leaving the screen, "Show all n in Transactions", and the rule from a
      transaction.
- [ ] The spec gets a closing section, "What moved in slices 2 and 3", for any departure;
      `docs/app.md` and `docs/visual-design.md` already say what was built.
