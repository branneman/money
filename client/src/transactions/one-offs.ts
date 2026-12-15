// The changes to the lens's one-offs made from the selection bar and from the sheet. A
// transfer between own accounts is never a one-off, so it is never marked.
import { isLineOrControl } from "@money/shared";
import type { OneOffChange } from "@money/shared";
import type { Row } from "./query.ts";
import { refOf } from "./selection.ts";

// The note as typed: a control or line-separating character, such as a pasted tab, becomes a
// space, which the server would refuse otherwise; then trimmed, and none when nothing is left.
export const noteOf = (text: string): string | null => {
  const trimmed = [...text]
    .map((c) => (isLineOrControl(c) ? " " : c))
    .join("")
    .trim();
  return trimmed === "" ? null : trimmed;
};

export const markable = (rows: readonly Row[]): Row[] =>
  rows.filter((r) => !r.categorised.own && r.oneOff === null);

export const marked = (rows: readonly Row[]): Row[] => rows.filter((r) => r.oneOff !== null);

// Marks every markable row without a note; marks already there keep theirs.
export const markChange = (rows: readonly Row[], version: number): OneOffChange => ({
  version,
  set: markable(rows).map((r) => ({ transaction: refOf(r.transaction) })),
  clear: [],
});

// Marks the one row with its note, or with none: marking from the sheet, and changing the note.
export const noteChange = (row: Row, version: number, note: string | null): OneOffChange => ({
  version,
  set: [{ transaction: refOf(row.transaction), ...(note === null ? {} : { note }) }],
  clear: [],
});

export const unmarkChange = (rows: readonly Row[], version: number): OneOffChange => ({
  version,
  set: [],
  clear: marked(rows).map((r) => refOf(r.transaction)),
});
