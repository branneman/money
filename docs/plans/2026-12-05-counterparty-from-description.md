# The counterparty from the description: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a source gives no counterparty name, the normalised view can take one from
the first line of the description, opt-in per bank and per import format.

**Architecture:**

- A small pure module, `shared/src/archive/counterparty.ts`, holds the default pattern, the
  pattern check and the fallback.
- `validateConfig` checks the new field on banks and on import formats.
- `normalise` and `view` take the configuration's banks, accounts and imports instead of the
  formats alone, and apply the fallback only after the source's own name.

**Tech Stack:** Node 24 TypeScript without a build step, `node:test`.

**Spec:** docs/specs/2026-12-05-counterparty-from-description.md

## Global Constraints

- **The field:** `counterparty_from_description`, optional, on `banks.<key>` and on an
  import format. Its value is `true` or `{ "pattern": "<regular expression>" }`.
- **The default pattern:** `^(.+?)\s{2,}`.
- **Regular expressions** are compiled with the `u` flag, both when checked and when used.
- **A pattern must compile and have exactly one capturing group.** Each failure is a
  configuration problem that names the field, never the pattern.
- **The source's own counterparty always comes first.** The fallback is tried only when that
  name is missing, or is whitespace only.
- **The fallback reads the first line of the description,** as the view builds it.
  - The capture's runs of whitespace become single spaces, and it is trimmed.
  - If the line doesn't match, or the capture comes out empty, the counterparty is `null`.
- **Nothing outside the name changes.** `counterparty_account` stays as the source gives
  it, and `raw` is untouched.
- **No bank is named anywhere,** and fixture values are invented.
- **Messages never repeat a value from `raw` or from the configuration's patterns.**

## Review Focus

1. **A pattern that matches but captures only whitespace** gives `null`, not `""`. The
   fallback tests in Task 1 cover it.
2. **An API record whose account has no configuration entry** (as in `view` tests over
   bare records) gets no fallback, and doesn't throw. Covered in Task 2.
3. **A description whose first line is empty** but whose second line has the text is not
   searched past the first line. The API drops empty remittance lines, so its first line is
   the first one with text in it; an import's empty cells are dropped the same way. Covered
   in Task 2.
4. **The pattern is compiled once per pattern,** not once per record. That's 30,000 records
   on every `GET /api/data`. The fallback in Task 1 caches compiled patterns by their text.
5. **A whitespace-only `creditor.name`** is replaced by the fallback when the source opts
   in, and is left exactly as today when it doesn't. Covered in Task 2.

---

### Task 1: The fallback and its configuration

**Files:**

- Create: `shared/src/archive/counterparty.ts`
- Create: `shared/src/archive/counterparty.test.ts`
- Modify: `shared/src/config/config.ts` (types `Bank`, `ImportFormat`, `Config`; validation
  of banks and formats)
- Modify: `shared/src/config/config.test.ts`
- Modify: `shared/src/index.ts` (export the new names if the index re-exports archive
  modules one by one)

**Interfaces:**

- Produces:
  - `type CounterpartyFallback = true | { pattern: string }` (in `config.ts`).
  - `type Bank = { aspsp: { name: string; country: string }; counterparty_from_description?: CounterpartyFallback }`.
    `Config.banks` becomes `Record<string, Bank>`. `ImportFormat` gains
    `counterparty_from_description?: CounterpartyFallback`.
  - `DEFAULT_COUNTERPARTY_PATTERN = "^(.+?)\\s{2,}"`.
  - `patternProblem(pattern: string): "does not compile" | "must have exactly one capturing group" | null`.
    It counts the groups with `new RegExp(pattern + "|", "u").exec("")`, whose length is
    the number of groups plus one.
  - `fromDescription(fallback: CounterpartyFallback | undefined, description: string): string | null`.
    It returns `null` when `fallback` is undefined. Compiled patterns are cached in a
    module-level `Map<string, RegExp>`.

- [ ] **Step 1: Write the failing tests** in `counterparty.test.ts`:
  - **The default** `true` on `"Shop Name   >CITY 1.2.2026 rest"` gives `"Shop Name"`.
  - **The default** on `"Verrekening vorig overzicht"` gives `null`.
  - **A custom pattern** `{ pattern: "^(.+?) \\d{1,2}\\.\\d{1,2}\\.\\d{4} " }` on the first
    string gives `"Shop Name >CITY"`, with whitespace collapsed.
  - **Only the first line** is read: `"no shape here\nShop   X"` gives `null`.
  - **A capture of whitespace only:** `{ pattern: "^(\\s*)x" }` on `"   x"` gives `null`.
  - **No fallback:** `undefined` gives `null` for any text.
  - **The empty description:** `""` gives `null`.
  - **`patternProblem`:**
    - `"("` gives `"does not compile"`;
    - `"^.+$"` and `"^(a)(b)"` give `"must have exactly one capturing group"`;
    - `"^(?:a)(b)"` and the default give `null`.

- [ ] **Step 2: Run** `npm test`. The new tests fail, because the module doesn't exist.

- [ ] **Step 3: Implement** `counterparty.ts`.

- [ ] **Step 4: Write the failing config tests** in `config.test.ts`. They follow its
      existing style of whole problem lists. Use `at` as the file's labels produce it (look at
      existing tests for the exact form).
  - `banks.<key>.counterparty_from_description: true` and `{ pattern: "^(.+?)\\s{2,}" }`
    are accepted; so are the same on an import format.
  - Problems, for a bank and for a format (the format's problems carry its own `at`
    prefix, as the other format fields' do):
    - `false`, `"yes"` and `{}` each give
      `"<at>: counterparty_from_description must be true or name a pattern"`;
    - `{ pattern: "(" }` gives
      `"<at>: counterparty_from_description.pattern does not compile"`;
    - `{ pattern: "^.+$" }` gives
      `"<at>: counterparty_from_description.pattern must have exactly one capturing group"`;
    - `{ pattern: "^(a)", flags: "i" }` gives the usual unknown-field problem under
      `counterparty_from_description`;
    - a problem never contains the pattern's text. Assert with a pattern such as
      `"(planted"` that `"planted"` appears in no problem.

- [ ] **Step 5: Run** `npm test`. The config tests fail.

- [ ] **Step 6: Implement** one helper, `fallbackProblems(value: unknown): string[]`, in
      `config.ts`. Use it for banks (add `counterparty_from_description` to the bank's known
      fields) and for formats (add it to `FORMAT_FIELDS`). It must not be added to
      `namedColumns`, because it names no column.

- [ ] **Step 7: Run** `npm run typecheck && npm test`. All pass.

- [ ] **Step 8: Commit** with
      `feat(shared): a counterparty_from_description setting for banks and import formats`.

### Task 2: The view applies it

**Files:**

- Modify: `shared/src/archive/normalise.ts`, `shared/src/archive/view.ts`
- Modify: `shared/src/archive/normalise.test.ts`, `shared/src/archive/view.test.ts`, and
  any other test that calls `normalise` or `view`
- Modify: `server/src/archive.ts:15`, `sync/src/import/rows.ts:47`

**Interfaces:**

- Consumes: `fromDescription`, `CounterpartyFallback`, `Bank` from Task 1.
- Produces:
  - `type Sources = Pick<Config, "banks" | "accounts" | "imports">` (in `normalise.ts`,
    exported).
  - `normalise(record: ArchiveRecord, sources: Sources): Transaction`.
  - `view(records: readonly ArchiveRecord[], sources: Sources): Transaction[]`.
  - An API record's fallback is `sources.banks[sources.accounts[record.account]?.bank]?.counterparty_from_description`,
    read with `Object.hasOwn` guards. A missing account or bank means no fallback.
  - An import record's fallback is its format's.

- [ ] **Step 1: Write the failing tests** in `normalise.test.ts`. Use the file's existing
      record builders and an invented bank `bnka`.
  - **API, debit, no creditor:** first remittance line `"Shop   >CITY 1.2.2026"`, bank opts
    in with `true`. `counterparty_name` is `"Shop"`, and `counterparty_account` stays
    `null`.
  - **API, with a creditor name:** the same record with `creditor.name` `"Real Name"` keeps
    `"Real Name"`, even though the description would match.
  - **API, creditor name `"   "`:** with the bank opted in it gives `"Shop"`. With it not
    opted in, it gives `"   "`, as today.
  - **API, the bank not opted in:** a nameless record gives `null`.
  - **API, account not in `sources.accounts`:** gives `null` and doesn't throw.
  - **API, money in, no debtor:** uses the fallback in the same way.
  - **Import, no counterparty column, format opts in:** the description column
    `"SHOP NAME        CITY    NLD"` gives `"SHOP NAME"`.
  - **Import, the counterparty column filled:** the column wins.
  - **Import, first description cell empty and second filled:** the second becomes the
    first line, as the view already drops empty cells, so it is read. This pins
    "first line as the view builds it".
  - **Description unchanged:** `description` is the same with and without the fallback.

- [ ] **Step 2: Run** `npm test`. The new tests fail.

- [ ] **Step 3: Implement.**
  - Change `normalise` and `view` to take `sources`.
  - In `normaliseApi` and `normaliseImport`, compute the description first. Then set
    `counterparty_name` to the source's name when it has non-whitespace text, else to
    `fromDescription(fallback, description)` when the source opts in, else to the source's
    name as today.
  - Update the callers:
    - `server/src/archive.ts` passes `config`;
    - `sync/src/import/rows.ts` passes `{ banks: {}, accounts: {}, imports: { [PROBE]: format } }`;
    - the tests that call `view` or `normalise` pass sources the same way.

- [ ] **Step 4: Run** `npm run typecheck && npm test`. All pass.

- [ ] **Step 5: Commit** with
      `feat(shared): the view takes a missing counterparty from the description when a source asks`.

### Task 3: Fixtures, docs, and the spec's close

**Files:**

- Modify: `fixtures/household.ts` (the card's remittance first lines), `fixtures/world.ts`
  (the `card-export` format)
- Regenerate: `fixtures/archive/`, `fixtures/config.json` with `npm run fixtures`
- Modify: `docs/sync.md` (configuration: banks and the field), `docs/archive-format.md`
  (the view and the import format example)
- Modify: the spec, with a closing "What moved while it was built" section

- [ ] **Step 1: Fixtures.**
  - Give the invented card transactions' first remittance line the padded shape, with
    invented values only. For example `"NETFLIX.COM        AMSTERDAM    NLD"`, and the same
    for the other card lines that go to the `card-export` format.
  - Add `counterparty_from_description: true` to the `card-export` format in `world.ts`.
  - Run `npm run fixtures`.
  - Check that the existing fixture rules (`fixtures/app-data/`) still match the same
    transactions: run `npm test`, which includes the fixture tests.

- [ ] **Step 2: Docs.**
  - In `docs/sync.md`, add a bullet next to `banks` for the field: what it does, `true`
    and its default, `{ "pattern" }`, the one-group rule, and that it only fills a missing
    name.
  - In `docs/archive-format.md`, say in the view's section that `counterparty_name` can
    come from the first description line when the source opts in, by bank for API records
    and by format for imports.
  - Add the field to the import format's field list and its example, if the doc has a
    field table.
  - Add the deployment order to `docs/sync.md` if a section covers configuration changes,
    or else next to the field: the image first, then the configuration.

- [ ] **Step 3: Spec close.** Add "What moved while it was built" to the spec. List
      anything that departed from it, or "Nothing" if it was built as written.

- [ ] **Step 4: Run** `npm run typecheck && npm run lint && npm run format:check && npm test`.
      All pass.

- [ ] **Step 5: Commit** with `docs: the counterparty from the description` and the
      fixture change as `feat(fixtures): …`, as separate commits.
