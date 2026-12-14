# Between own accounts: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A transfer between two accounts of one owner set is recognised from the account
numbers, has no category, never reaches the inbox, and shows as Own accounts.

**Architecture:**

- A pure module, `shared/src/categories/own.ts`, says which numbers are a set's own and
  whether a transaction is between them.
- `categoriseAll` takes those numbers and answers `{ own: true }` before overrides and
  rules. `Categorised` becomes a union, so `tsc` lists every reader of a category.
- The client passes each set's numbers, from the lens's accounts and `accountNumbers`,
  wherever it categorises, and each screen decides what an own transfer is there.

**Tech Stack:** Node 24 TypeScript without a build step, `node:test`, React in `client`.

**Spec:** docs/specs/2026-12-14-between-own-accounts.md

## Global Constraints

- **Numbers are compared with `plainIban`** (`shared/src/util/iban.ts`) on both sides.
- **Only the transaction's own owner set.** Never every number the person owns.
- **The words, in `client/src/copy.ts`:**
  - `Own accounts`
  - `Between two accounts with the same owners, so it is neither spending nor income, and has no category.`
  - `1 between own accounts is left as it is.` and `${formatCount(n)} between own accounts are left as they are.`
  - `Takes none: everything it matches is between own accounts.`
- **No route, document or validator changes.** The server is untouched.
- **Every commit passes the pre-commit hook** (typecheck, lint, format, the whole suite).
  Tests run through `npm test`, or `TZ=Europe/Amsterdam node --test <file>` for one file.
- **No bank is named**, and every IBAN in a test uses check digits `00`.

## Review Focus

1. **A contribution from the person's private account to the shared one** stays
   categorised, in both sets, though the browser knows both numbers. Task 2's store test.
2. **A counterparty number written with spaces or in lower case** is still recognised.
   Task 1.
3. **A rule change never lists own transfers among its moves**, in the Rules preview, the
   inbox's Always and the dated rule's preview, because before and after both pass the same
   numbers. Task 2's `always`, `change` and `dated-rule` tests.
4. **An override stored on an own transfer** does nothing, and the sheet shows the own line,
   not "by hand". Task 2's categorise and `why` tests.
5. **An account with no IBAN** in the set (an import-only card) neither breaks nor widens
   the set. Task 1.

---

### Task 1: A set's own numbers

**Files:**

- Create: `shared/src/categories/own.ts`, `shared/src/categories/own.test.ts`
- Modify: `shared/src/index.ts` (export it)

**Interfaces:**

- Produces:
  - `ownNumbers(accounts: readonly string[], numbers: Readonly<Record<string, string>>): ReadonlySet<string>`:
    the `plainIban` of each account's number; an account absent from `numbers` adds none.
  - `isBetweenOwn(transaction: Transaction, own: ReadonlySet<string>): boolean`: the
    counterparty account, made plain, is in `own`; false when it is `null`.

- [ ] **Step 1: Write the failing tests** in `own.test.ts`: two accounts with numbers and one
      without give a set of two plain numbers; `NL00 BNKA 0000 0000 01` and
      `nl00bnka0000000001` are both recognised against `NL00BNKA0000000001`; a `null`
      counterparty account and another set's number are not.
- [ ] **Step 2: Run them and see them fail** (`own.ts` does not exist).
- [ ] **Step 3: Implement both functions.**
- [ ] **Step 4: Run them and see them pass.**
- [ ] **Step 5: Commit** `feat(shared): which account numbers are an owner set's own`.

### Task 2: Categorising knows own accounts

One commit: the union breaks every reader at once, and the hook type-checks the whole repo.

**Files:**

- Modify: `shared/src/categories/categorise.ts`, `preview.ts`, `suggest.ts`, their tests,
  `shared/src/index.ts`
- Modify: `client/src/data/store.ts`, `client/src/rules/change.ts`,
  `client/src/transactions/dated-rule.ts`, `client/src/inbox/always.ts`, `queue.ts`,
  `Inbox.tsx`, `client/src/categories/totals.ts`, `client/src/rules/stats.ts`, `Rules.tsx`,
  `client/src/transactions/query.ts`, `columns.ts`, `RowList.tsx`, `Transactions.tsx`,
  `why.ts`, `TransactionSheet.tsx`, `client/src/copy.ts`, and every test that builds a
  `Categorised` literal (each gains `own: false`)

**Interfaces:**

- Consumes: Task 1's `ownNumbers`, `isBetweenOwn`.
- Produces:
  - `type Assigned = { own: false; category: string | null; why: Why }`
  - `type Categorised = Assigned | { own: true }`
  - `categoriseAll(transactions, rules, overrides, categories, own: ReadonlySet<string>): Map<string, Categorised>`;
    `categoriseOne` keeps its parameters and returns `Assigned` (the overrides' and rules'
    answer; its callers have already ruled out own transfers).
  - `isUncategorised(c: Categorised): boolean`, in `categorise.ts`.
  - `ownNumbersOf(data: Data, set: OwnerSet): ReadonlySet<string>`, in `store.ts`.
  - The `Lens` of `change.ts` and the lens of `datedRulePreview` gain `own: ReadonlySet<string>`.
  - In `query.ts`: `OWN_ACCOUNTS = "own-accounts"` and
    `categoryKeyOf(c: Categorised): string | null` (`OWN_ACCOUNTS` for own, else the
    category). The filter, the grouping and the labels read through it.
  - `Explanation` in `why.ts` gains `{ kind: "own" }`.

- [ ] **Step 1: Write the failing shared tests.**
  - `categorise.test.ts`: an own transfer is `{ own: true }` with an override on it, with a
    rule that matches it, and under a takes-over rule listing uncategorised; a
    transaction whose counterparty is outside `own` is categorised as before.
  - `preview.test.ts`: a transaction own both before and after is no move.
  - `suggest.test.ts`: own transfers with the same counterparty key are not counted.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement in `shared`.** Own is checked first in `categoriseCompiled`;
      `preview` skips a transaction that is own on either side; `suggest` skips own results.
- [ ] **Step 4: Run the shared tests and see them pass.**
- [ ] **Step 5: Write the failing client tests.**
  - `store.test.ts`: in a store with a private and a shared lens, a transfer between the
    private account and its savings is own; a transfer from the private account to the
    shared one is not, in either set (Review Focus 1).
  - `always.test.ts`, `change.test.ts`, `dated-rule.test.ts`: a rule that would match an
    own transfer moves nothing for it.
  - `queue.test.ts`: an own transfer is neither in the queue nor in its count.
  - `totals.test.ts`: an own transfer adds to no category.
  - `query.test.ts`: the category filter on `OWN_ACCOUNTS` keeps only own rows; on `null`,
    none of them; any `how` filter drops them; grouping by category gives them their
    own group.
  - `why.test.ts`: an own row explains as `{ kind: "own" }`.
- [ ] **Step 6: Run `npm run typecheck`** and work through every error by area, as the
      interfaces above say. `RowList`'s category cell shows `Own accounts` in the quiet
      weight, no dot and no by-hand or by-rule mark. `TransactionSheet` shows the sheet line
      for `{ kind: "own" }`. `Transactions.tsx` labels `OWN_ACCOUNTS` in chips and group
      headers. `stats.ts` reads `why` only from `Assigned` rows.
- [ ] **Step 7: Run `npm run typecheck` and `npm test`** and see both pass.
- [ ] **Step 8: Commit** `feat: a transfer between own accounts has no category`.

### Task 3: What the selection and the rules say

**Files:**

- Modify: `client/src/transactions/selection.ts`, `SelectionBar.tsx`, `FilterPanel.tsx`,
  `client/src/rules/stats.ts`, `Rules.tsx`, `client/src/copy.ts`, and their tests

**Interfaces:**

- Consumes: Task 2's `Categorised`, `OWN_ACCOUNTS`.
- Produces:
  - `ownCount(rows: readonly Row[]): number` in `selection.ts`.
  - `RuleStats` gains `ownOnly: boolean`: it takes none, it matches at least one row, and
    every row it matches is own. When `ownOnly`, `shadowedBy` is `null`.

- [ ] **Step 1: Write the failing tests.**
  - `selection.test.ts`: `setByHand` over two own rows and one other sets only the other;
    `ownCount` is 2.
  - `stats.test.ts`: a first rule whose counterparty accounts are the set's own is
    `ownOnly` with `takes` 0; the same rule below another that matches the same rows is
    `ownOnly` and not shadowed; a rule matching one own and one other row is not
    `ownOnly`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** `SelectionBar` shows the selection line when `ownCount` is not 0. `Rules.tsx` shows the takes-none line for `ownOnly`. `FilterPanel`'s category
      select offers Own accounts after Uncategorised.
- [ ] **Step 4: Run `npm test` and see it pass.**
- [ ] **Step 5: Commit** `feat(client): the selection and the rules say what is between own accounts`.

### Task 4: Checked by hand, and the docs

**Files:**

- Modify: `docs/app.md`, `docs/architecture.md`,
  `docs/specs/2026-12-14-between-own-accounts.md`

- [ ] **Step 1: Check in `npm run dev`**, logged in as each fixture person (docs/app.md has
      the logins): a fixture transfer to a savings account reads Own accounts in the table
      and the sheet; the inbox count drops by the own transfers that were uncategorised; the
      category filter's Own accounts keeps only those; a rule written there with a savings account as its
      counterparty account shows the takes-none line (the fixture rules have none); a contribution to the shared
      account keeps its category.
- [ ] **Step 2: Update `docs/app.md`.** "Between own accounts" says it is built (drop
      "Decided … not built", keep the `savings` bullet as decided for 5d); the calculation
      gains its first line; "Every transaction has exactly one category" becomes either
      between own accounts or exactly one category; the Inbox, Transactions and Rules
      entries under Screens say what they show. `docs/architecture.md`'s status line names it
      as built.
- [ ] **Step 3: Close the spec** with a section saying what moved while building, or that
      nothing did.
- [ ] **Step 4: Run `npm run format`, then commit** `docs: between own accounts is built`.
