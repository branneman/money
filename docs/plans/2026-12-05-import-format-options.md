# Import format options Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An import format can derive its identifier from a hash of listed columns, name its currency once, and take the amount's sign from another column.

**Architecture:** Three additive shapes in `ImportFormat` (`shared/src/config/config.ts`), validated at startup. The view (`shared/src/archive/normalise.ts`) reads the fixed currency and the sign column. The hashed identifier is computed only at import (`sync/src/import/`), with `node:crypto`, and stored as the record's `id`; nothing downstream recomputes it.

**Tech Stack:** TypeScript run directly by Node (erasable syntax only), `node:test`, `node:crypto`. No new dependencies.

**Spec:** `docs/specs/2026-12-05-import-format-options.md`

## Global Constraints

- Every existing format keeps its meaning, unchanged: `{ "column": ... }` stays valid for `id` and `currency`.
- Messages never contain a value from the file or a header name; they name fields (`id, column 2`, `sign`).
- `shared` stays browser-safe: no `node:` import reachable from `shared/src/index.ts`. The hash lives in `sync`.
- Test values are invented; every IBAN has check digits `00`; no real bank's column header appears anywhere.
- Relative imports carry `.ts`; type-only imports use `import type`.
- Run tests through `npm test` (or `TZ=Europe/Amsterdam node --test <file>`), never a bare `node --test`.
- Commits: conventional, scope `shared`, `sync`, or none for docs. Never `--no-verify`.

## Review Focus

1. **Hash input ambiguity:** cells `["a,b", "c"]` and `["a", "b,c"]`, or a cell holding a quote or a line break, must give different identifiers. Test in Task 3.
2. **The same row read from a `windows-1252` and a `utf-8` file** must hash the same: the hash is over decoded text, UTF-8 encoded. Test in Task 3 (`hashIdentifier` of a cell with `é` equals the hash of the same string built from code points).
3. **A zero amount marked `negative`** must be `0`, never `-0`. Test in Task 2 (`Object.is(amount, 0)`).
4. **A fixed currency together with an `original_currency` column** still pairs and signs the original amount. Test in Task 2.
5. **An unhashed column changing between two imports** is a revision, not a new record. Test in Task 3, through `merge` as the existing import convergence tests use it.

---

### Task 1: The three shapes in the configuration

**Files:**

- Modify: `shared/src/config/config.ts`
- Test: `shared/src/config/config.test.ts`

**Interfaces:**

- Produces (exported from `config.ts`, and re-exported where `ImportFormat` already is):
  ```ts
  export type IdField = { column: string } | { hash: string[] };
  export type CurrencyField = { column: string } | { value: string };
  export type SignColumn = { column: string; negative: string; positive: string };
  // ImportFormat: id: IdField; currency: CurrencyField; sign?: SignColumn
  ```
- `namedColumns(format)` now yields, in this order: `account`; `id` (for `{ column }`) or `id, column 1`…`id, column N` (for `{ hash }`); `date`; `amount`; `sign` (when present); `currency` (only for `{ column }`); then the optional fields as today; then `description, column N`.

- [ ] **Step 1: Write the failing tests** in `config.test.ts`

  Accepted, and returned unchanged (`deepEqual` with the input, like the thousands test):

  ```ts
  aFormat({
    id: { hash: ["Booked", "Counterparty", "Amount"] },
    currency: { value: "EUR" },
    sign: { column: "Direction", negative: "Debit", positive: "Credit" },
  });
  ```

  Add to the `wrong` table, each with its message:

  | case                      | format override                                                           | message                                                                  |
  | ------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
  | id with both keys         | `id: { column: "Sequence", hash: ["Booked"] }`                            | `/imports\.x: id must name a column or list columns to hash/`            |
  | id with neither           | `id: {}`                                                                  | same                                                                     |
  | empty hash                | `id: { hash: [] }`                                                        | `/imports\.x: id\.hash must list at least one column/`                   |
  | non-text in hash          | `id: { hash: ["Booked", 3] }`                                             | same                                                                     |
  | repeated hash column      | `id: { hash: ["Booked", "Booked"] }`                                      | `/imports\.x: id\.hash names a column twice/`                            |
  | currency with both keys   | `currency: { column: "Currency", value: "EUR" }`                          | `/imports\.x: currency must name a column or a value/`                   |
  | currency with neither     | `currency: {}`                                                            | same                                                                     |
  | bad currency value        | `currency: { value: "eur" }`                                              | `/imports\.x: currency\.value must be three capital letters/`            |
  | sign missing a key        | `sign: { column: "Direction", negative: "Debit" }`                        | `/imports\.x: sign must name a column, a negative and a positive value/` |
  | sign with an empty value  | `sign: { column: "Direction", negative: "", positive: "Credit" }`         | same                                                                     |
  | sign values equal         | `sign: { column: "Direction", negative: "D", positive: "D" }`             | `/imports\.x: sign\.negative must differ from sign\.positive/`           |
  | sign unknown field        | `sign: { column: "Direction", negative: "D", positive: "C", trim: true }` | `/imports\.x: sign: trim is not a field the configuration knows/`        |
  | sign naming the id column | `sign: { column: "Sequence", negative: "D", positive: "C" }`              | `/imports\.x: id names the same column as sign/`                         |

  Add a test that a hashed id may share columns with other fields (`id: { hash: ["Account", "Amount", "Text 2"] }` is valid). Extend the `namedColumns` tests: a hash format with `sign` and a fixed currency lists `["id, column 1", "Booked"]`, …, `["sign", "Direction"]` and no `currency` entry. The existing `namedColumns` expectation for `aFormat()` stays unchanged.

- [ ] **Step 2: Run to verify they fail**

  Run: `TZ=Europe/Amsterdam node --test shared/src/config/config.test.ts`
  Expected: the new cases FAIL; existing ones pass.

- [ ] **Step 3: Implement** in `config.ts`: the types above; `sign` in `FORMAT_FIELDS`; validators for the three shapes with exactly the messages above, using `unknownFields` for `id`, `currency` and `sign` objects and `CURRENCY_CODE` from `../util/amounts.ts` for `value`; `namedColumns` as in Interfaces; the same-column rule compares only an `{ column }` id (a hashed id is exempt). Fix every type error `npm run typecheck` reports from the union types (`rows.ts` reads `format.id.column`; narrow it there with `"column" in format.id`, leaving the hash for Task 3; `normalise.ts` reads `format.currency`, likewise until Task 2).

- [ ] **Step 4: Run to verify they pass**

  Run: `TZ=Europe/Amsterdam node --test shared/src/config/config.test.ts && npm run typecheck`
  Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

  `git commit -m "feat(shared): a hashed identifier, a fixed currency and a sign column in import formats"`

### Task 2: The view reads a fixed currency and a sign column

**Files:**

- Modify: `shared/src/archive/normalise.ts` (`normaliseImport`)
- Test: `shared/src/archive/normalise.test.ts`

**Interfaces:**

- Consumes: `CurrencyField`, `SignColumn` from Task 1.
- Produces: no new export; `normalise` behaves as below.

- [ ] **Step 1: Write the failing tests.** Use a format `SIGNED = aFormat({ currency: { value: "EUR" }, sign: { column: "Direction", negative: "Debit", positive: "Credit" } })` and rows `anImportRaw({ Amount: "12,34", Direction: "Debit", Currency: "" })`.
  - `Debit` gives `amount: -1234, currency: "EUR"`; `Credit` gives `1234`.
  - `0,00` with `Debit` gives an amount for which `Object.is(amount, 0)`.
  - With `"Original amount": "10,00", "Original currency": "USD"` and `Debit`: `original_amount: -1000, original_currency: "USD"`.
  - A fixed currency without `sign`: `aFormat({ currency: { value: "DKK" } })` reads `Amount: "-12,34"` as `-1234` in `DKK`, whatever the `Currency` cell holds.
  - Add to the `unreadable` table, each also passing its existing privacy assertions: `Amount: "-12,34"` under `SIGNED` → `/has an amount that cannot be read$/`; `Amount: "+12,34"` → same; `"Original amount": "-10,00"` with `USD` → `/has an original amount that cannot be read$/`; `Direction` of `"Debit "`, `"debit"`, `""`, `"Other"` → `/has a sign that cannot be read$/`.

- [ ] **Step 2: Run to verify they fail**

  Run: `TZ=Europe/Amsterdam node --test shared/src/archive/normalise.test.ts`
  Expected: the new cases FAIL.

- [ ] **Step 3: Implement** in `normaliseImport`: the currency is `format.currency.value` when it has one, else the cell, checked as today. With `format.sign`: an amount or original-amount cell starting with `+` or `-` is unreadable; the sign cell must equal `negative` or `positive` exactly, else `failure(record, "has a sign that cannot be read")`; apply it with the existing `withSign`. The original amount keeps taking its sign from `amount`.

- [ ] **Step 4: Run to verify they pass**

  Run: `TZ=Europe/Amsterdam node --test shared/src/archive/normalise.test.ts && npm run typecheck`
  Expected: PASS.

- [ ] **Step 5: Commit**

  `git commit -m "feat(shared): the view reads a fixed currency and a sign column"`

### Task 3: The import derives a hashed identifier

**Files:**

- Create: `sync/src/import/identifier.ts`, `sync/src/import/identifier.test.ts`
- Modify: `sync/src/import/rows.ts`
- Test: `sync/src/import/rows.test.ts`

**Interfaces:**

- Consumes: `IdField` from Task 1.
- Produces:

  ```ts
  // identifier.ts
  export const hashIdentifier = (cells: readonly string[]): string;
  // SHA-256 of JSON.stringify(cells), lowercase hex, first 32 characters.
  export const identifierReader = (id: IdField, header: readonly string[]): ((cells: readonly string[]) => string);
  // { column }: the cell as it is. { hash }: hashIdentifier of the listed cells, in the listed order.
  ```

- [ ] **Step 1: Write the failing tests**

  `identifier.test.ts`:
  - Known answers: `hashIdentifier(["2025-01-02", "Example Shop", "-12,34"]) === "5f39e4fee42d8ad91144f40d4c477ed6"`, and `hashIdentifier(["Example Shop", "2025-01-02", "-12,34"]) === "cffa28c4b71c15eb096f503c023ab547"` (order matters).
  - `hashIdentifier(["a,b", "c"]) !== hashIdentifier(["a", "b,c"])`; `["a\"", "b"]` vs `["a", "\"b"]` differ; `["a\nb"]` vs `["a", "b"]` differ.
  - `hashIdentifier(["café"]) === hashIdentifier([String.fromCodePoint(0x63, 0x61, 0x66, 0xe9)])`, and its result is 32 characters of `[0-9a-f]`.
  - Cells are not trimmed: `["x "]` and `["x"]` differ.

  `rows.test.ts`, with `HASHED = aFormat({ id: { hash: ["Booked", "Counterparty", "Amount"] } })`:
  - A row's `id` is `hashIdentifier(["2025-01-02", "Example Shop", "-12,34"])`, its `raw` untouched.
  - Two rows identical in the hashed columns, differing in `Sequence`, refuse the file with exactly `row 3 repeats the identifier of row 2`.
  - The same identical rows for two different accounts are accepted.
  - A header lacking `Counterparty` refuses with `the header lacks the column that the format names as id, column 2`; under a format with `sign: { column: "Direction", … }`, a header lacking `Direction` refuses with `… names as sign`.
  - The existing "a refusal never repeats a cell or a header name" test, repeated with `HASHED`.
  - Review Focus 5: read one row, then the same row with `Text 1` changed; merge the second batch onto the first as the import convergence tests do; the result is one record with one revision. Merging the first batch twice changes nothing.

- [ ] **Step 2: Run to verify they fail**

  Run: `TZ=Europe/Amsterdam node --test sync/src/import/identifier.test.ts sync/src/import/rows.test.ts`
  Expected: FAIL, `identifier.ts` missing.

- [ ] **Step 3: Implement** `identifier.ts` with `createHash` from `node:crypto`, and use `identifierReader(format.id, header)` in `readRows` in place of `cells[at.id]`. The empty-identifier and repeat checks stay as they are.

- [ ] **Step 4: Run to verify they pass**

  Run: `TZ=Europe/Amsterdam node --test sync/src/import/*.test.ts && npm run typecheck`
  Expected: PASS.

- [ ] **Step 5: Commit**

  `git commit -m "feat(sync): an import derives its identifier from a hash of listed columns"`

### Task 4: The durable docs, and the spec's closing section

**Files:**

- Modify: `docs/archive-format.md` (Identity; Import formats), `docs/sync.md` (configuration rules; "What is checked in a row"), `docs/specs/2026-12-05-import-format-options.md` (append "What moved while it was built")

- [ ] **Step 1: Update `archive-format.md`.** Identity: an import's `id` is the identifier column's cell, or the 32-character hash of the listed columns. Import formats: the example gains nothing (it stays the column form); after it, document `id.hash` (input, order fixed once used, exempt from the same-column rule), `currency.value`, and `sign` with an example of each, in the style of the `thousands` paragraph. `currency` stays required, in either shape.

- [ ] **Step 2: Update `sync.md`.** The rule on the `id` column applies to `{ column }` only, and covers `sign`. "What is checked in a row": the identifier is a cell or a hash; with a hash, two rows identical in the hashed columns are a repeated identifier; the sign cell is part of what the view reads. Note under "Reading the summary" that with every column hashed, `changed` is always 0 and a reworded row counts as `new`.

- [ ] **Step 3: Append "What moved while it was built"** to the spec: departures from it, or "nothing moved".

- [ ] **Step 4: Verify**

  Run: `npm run format:check && npm test`
  Expected: all pass.

- [ ] **Step 5: Commit**

  `git commit -m "docs: a hashed identifier, a fixed currency and a sign column in import formats"`

### Finishing

Rebase onto `main`, then integrate per CLAUDE.md: `ExitWorktree` (keep), `git merge --ff-only` into the main checkout's `main`, the full suite there, push, watch the run. The slice is a few hundred lines: squash it into one commit before the fast-forward unless the history reads better kept.
