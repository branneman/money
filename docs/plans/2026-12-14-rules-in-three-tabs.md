# Rules in three tabs: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

This plan holds the slices one at a time. Slice 1 is below; slices 2 and 3 are planned once
slice 1 has landed.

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
