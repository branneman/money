// A row's identifier, as an import format describes it: a column's cell, or a hash of the
// listed columns' cells for an export that has no identifier of its own. The hash is
// computed here, once, and stored as the record's id; nothing recomputes it.
import { createHash } from "node:crypto";

import type { IdField } from "@money/shared";

// SHA-256 of the cells as a JSON array, so no two lists of cells give the same input,
// whatever they contain. 32 hex characters, 128 bits: opaque, so safe in a message. The
// text is hashed as UTF-8, after decoding, so the file's encoding does not change it.
export const hashIdentifier = (cells: readonly string[]): string =>
  createHash("sha256").update(JSON.stringify(cells), "utf8").digest("hex").slice(0, 32);

// Reads a row's identifier. The header has been checked to hold every column named.
export const identifierReader = (
  id: IdField,
  header: readonly string[],
): ((cells: readonly string[]) => string) => {
  if ("column" in id) {
    const at = header.indexOf(id.column);
    return (cells) => cells[at];
  }
  const at = id.hash.map((column) => header.indexOf(column));
  return (cells) => hashIdentifier(at.map((index) => cells[index]));
};
