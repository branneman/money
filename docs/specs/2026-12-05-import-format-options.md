# Spec: three import format options

Not a slice of the build order in [architecture.md](../architecture.md): three additions to the import format schema, so a bank's export that the schema cannot describe today can be imported. Written 2026-12-05. Once it has shipped this file is history and is not kept up to date.

## Goal

An import format can describe an export file that has:

- **no identifier column**, by deriving the identifier from a hash of the columns the format lists;
- **no currency column**, by naming the currency once in the format;
- **an unsigned amount with its direction in another column**, by naming that column and the two values it holds.

Every existing format keeps its meaning, unchanged. The three additions are independent of one another: a format may use any of them.

## Why now

The owner wants to import the history of an account at a bank whose export has all three gaps, once, before the account is closed. Whether that bank is ever synced through the API is undecided, so the import may be the only route its history has into the archive.

The file is described here only by its shape: comma-delimited, CRLF, double-quoted cells; a date as `YYYYMMDD`; the amount unsigned with a decimal comma; the currency only in the amount column's header name; the direction as one of two words in its own column; no column that identifies a transaction on every row. The owner ran a check over the full file (2,224 rows): no two rows are identical in every cell.

## Approaches considered, for the identifier

1. **A hash of listed columns (chosen).** The format lists the columns that describe a transaction; the identifier is a hash of those cells. Re-exporting an overlapping range gives the same identifiers, a bank adding a column later changes nothing, and a hash is opaque, so it is safe in messages. Its cost: a bank that rewords a hashed cell between two exports gets a new identifier, so the row comes back as a new record and never as a revision.
2. **A hash of every column.** Nothing to configure, but a column the bank adds later changes every identifier, and an overlapping import then doubles everything.
3. **The date and the row's position within its day.** Depends on the export's order; one late-booked row shifts every later number, and merge then records different transactions as revisions of each other, without a word. Ruled out.
4. **A reference extracted from a free-text column.** Not every row carries one. Ruled out.

Approach 1 was first sketched with two more parts: rows identical in the hashed columns numbered `#1`, `#2` instead of refused, and a count of new rows dated inside a range already imported. Both are left out (see "Not in this slice"): the file at hand has no repeated rows and is imported once.

## What gets built

| Part                              | Does                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `shared/src/config/config.ts`     | The three shapes in `ImportFormat` and its validator; `namedColumns` names the new columns. |
| `shared/src/archive/normalise.ts` | Reads a fixed currency, and applies the sign column.                                        |
| `sync/src/import/rows.ts`         | Derives a hashed identifier; the existing checks apply to it unchanged.                     |
| `docs/archive-format.md`          | The import format section: the three shapes, with the example extended.                     |
| `docs/sync.md`                    | The configuration rules and "What is checked in a row".                                     |

### The identifier: `"id": { "hash": [...] }`

```json
"id": { "hash": ["Date", "Description", "Amount", "Direction", "Details"] }
```

- `id` is either `{ "column": ... }`, as today, or `{ "hash": [...] }`: exactly one of the two keys. Both, or neither, is an error.
- `hash` lists at least one column, as text, none twice. Each must be in the header, like every column the format names.
- **The identifier is** the SHA-256 of the row's cells in the listed columns, in the listed order, serialised as a JSON array of strings, written as lowercase hex and cut to its first 32 characters (128 bits). The cells are hashed as they are, untrimmed, exactly as `raw` stores them. JSON serialisation keeps the input unambiguous, whatever the cells contain.
- **The order of the list is part of the identifier.** Reordering, adding or removing a column gives every row a new identifier, and a later import of an overlapping range would then store each row twice. The documentation says so: a format's `hash` list is fixed once a file has been imported with it.
- It is computed in `sync`, at import, with `node:crypto`. The view never recomputes it, so `shared` stays browser-safe.
- **The rule that `id` may name no other field's column does not apply to a hash.** The rule exists because identifiers appear in messages, and a hash repeats none of its cells. A hashed list may therefore include the account, the amount or the description.
- **The existing checks apply unchanged.** Two rows of one account with the same hash are a repeated identifier, and reject the file with the existing message (`row N repeats the identifier of row M`). An empty identifier cannot occur.
- **What `changed` means.** A row identical in its hashed columns to a stored record, and different in another column, is a revision, as today. When every column is hashed, `changed` is always 0, and a reworded row is counted as `new`.

### The currency: `"currency": { "value": "EUR" }`

- `currency` is either `{ "column": ... }`, as today, or `{ "value": ... }`: exactly one of the two keys.
- `value` must be three capital letters, checked when the configuration is validated, so a mistyped currency stops every command rather than every row.
- The view reads it in place of a cell. Everything that depends on the currency (the number of decimals, an original amount's pairing) is unchanged.
- `namedColumns` does not list it, as it names no column.

### The sign: `"sign": { ... }`

```json
"sign": { "column": "Direction", "negative": "Debit", "positive": "Credit" }
```

- A new, optional top-level field of the format. `column`, `negative` and `positive` are all required: non-empty texts, and `negative` and `positive` must differ.
- **The cell is matched exactly**, untrimmed and case-sensitive, like a date or an amount. A cell that is neither value makes the row unreadable: `has a sign that cannot be read`. So the view refuses it, and so does `import`.
- **With `sign`, the amount cell must carry no sign of its own.** A leading `+` or `-` makes the amount unreadable (`has an amount that cannot be read`). Two sources for one direction could disagree, and nothing would say which is right.
- The amount's sign is `-` for `negative`, `+` for `positive`. A zero amount stays zero.
- `original_amount` takes the sign of `amount`, as it already does. An original amount cell with its own sign is refused, as for the amount.
- `namedColumns` names `sign`, so the header check covers it.
- The rule that the `id` column may be named by no other field covers `sign` too.

## Tests

Tier 1, next to the code. No fixture changes: the generated archive imports through the existing format, and this slice adds nothing it needs.

- **The validator:** each new shape accepted; each refused with a message naming the field and never a value: `id` with both or neither key, an empty or repeating `hash`, a non-text entry; `currency` with both or neither key, a `value` that is not three capital letters; `sign` missing a key, with an empty value, with equal values, with an unknown field; `sign` naming the `id` column. An existing format is still accepted unchanged.
- **The view:** a fixed currency is used; `negative` and `positive` give the two signs; a zero; an amount with a sign of its own under `sign` refused; a sign cell that is neither value, padded, or of another case refused; an original amount takes the sign.
- **The import:** a hashed identifier is stable for the same cells and differs when any listed cell differs; it depends on the list's order; two rows identical in the hashed columns reject the file with the existing message and repeat no cell; a re-import of the same file changes nothing; a row differing only in an unhashed column is a revision. A known-answer test fixes the identifier of one made-up row, so the hash's input format can never drift unnoticed.
- **The header check:** a missing hashed column and a missing sign column are each reported by field (`id, column 2`, `sign`), never by name.

Every value in a test is invented, and every IBAN has check digits `00`. No column header of a real bank's export appears.

## Not in this slice

- **Numbering identical rows** instead of refusing them. Add it when a file needs it. That slice must leave the first occurrence with its plain hash and number only the later ones, so no identifier already stored changes.
- **Warning about new rows dated inside an already-imported range**, to catch a bank that rewords text between exports.
- **A sign column for `original_amount` alone.**
- The real format for the owner's bank: it names the bank through its column headers, so it belongs to the production configuration only.

## Done when

- The three shapes are validated, read by the view and used by `import`, with the tests above.
- `docs/archive-format.md` and `docs/sync.md` describe them, including that a `hash` list is fixed once used.
- The owner can run `import <format> <file>` on the real file with the new shapes, and the check accepts it.

## What moved while it was built

Two things in the design moved, and some details were settled while building, all now in [archive-format.md](../archive-format.md) and [sync.md](../sync.md).

- **A hash is opaque, not "safe in messages".** Review found that an unkeyed SHA-256 over guessable cells lets someone who sees an identifier, and knows a row's other cells, confirm a guessed amount. The docs say so, and say where identifiers appear: only in errors about the archive, as every record's identity does. A keyed hash was not chosen: its key could never change.
- **Under `sign`, the original amount takes the sign column's direction**, not the sign of `amount`. They differ only for a zero amount, which would otherwise make a debit's original amount positive.
- The `archive-format.md` example keeps the column form; each new shape is shown inline in its own bullet instead, as the plan said, rather than in an extended example, as the table above said.

The details:

- `namedColumns` lists `sign` straight after `amount`, and a hashed identifier as `id, column 1` to `id, column N`. A fixed currency names no column, so it is not listed.
- The validator's messages: `id must name a column or list columns to hash`, `id.hash must list at least one column`, `id.hash names a column twice`, `currency must name a column or a value`, `currency.value must be three capital letters`, `sign must name a column, a negative and a positive value`, `sign.negative must differ from sign.positive`.
- While this was built, `main` gained `counterparty_from_description` ([its spec](2026-12-05-counterparty-from-description.md)), which changed `normalise` to take the configuration's banks, accounts and imports rather than the formats alone. The two are independent: a format may use both.
- The view checks the amount before the sign cell, so a row with both wrong reports the amount.
