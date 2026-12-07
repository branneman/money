import type { SaveResult } from "../api.ts";
import { saveCopy } from "../copy.ts";
import type { Notice } from "../transactions/use-override-save.ts";

// What a save that did not succeed is told to the person as. Null for a save that did.
// The server's problems are not shown: they are for developers, and name documents.
export const outcomeMessage = (result: SaveResult<unknown>): string | null => {
  switch (result.kind) {
    case "ok":
      return null;
    case "stale":
      return saveCopy.stale;
    case "invalid":
      return saveCopy.invalid;
    case "gone":
      return saveCopy.gone;
    case "signed-out":
      return saveCopy.signedOut;
    case "unavailable":
      return saveCopy.unavailable;
  }
};

// Whether the only way on is to load the page again.
export const needsReload = (result: SaveResult<unknown>): boolean =>
  result.kind === "signed-out" || result.kind === "gone";

// The label of the button that loads the page again, or null when that is not the way on.
export const reloadLabelOf = (result: SaveResult<unknown>): string | null => {
  if (!needsReload(result)) return null;
  return result.kind === "signed-out" ? saveCopy.logInAgain : saveCopy.reload;
};

// The words for a save that did not succeed: a problem, which the signal dot marks.
export const failedNotice = (result: SaveResult<unknown>): Notice => {
  const text = outcomeMessage(result);
  if (text === null) throw new Error("a save that worked has nothing to report as failed");
  return { text, reloadLabel: reloadLabelOf(result), problem: true };
};
