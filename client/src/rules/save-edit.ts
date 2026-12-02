// One change to a ruleset, worked out over the rules as they are and sent against the version
// they came from. What comes back says how it went, and which rules the store should take: the
// saved ones, or, when the other person saved first, theirs.
import type { Rule, RulesDocument } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { outcomeMessage, reloadLabelOf } from "../app/save-outcome.ts";
import type { RuleEdit } from "../data/edits.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import { movedCount, rulePreview } from "./change.ts";
import type { Lens } from "./change.ts";

export type RuleSaved =
  | { kind: "saved"; moved: number }
  // The other person saved first; their rules are the document to take.
  | { kind: "stale"; notice: Notice }
  // Over the rules as they are, the edit names a rule that is gone, or changes nothing.
  | { kind: "gone" | "same" }
  | { kind: "failed"; notice: Notice };

export const saveRuleEdit = async (
  send: (version: number, rules: Rule[]) => Promise<SaveResult<RulesDocument>>,
  lens: Lens,
  version: number,
  edit: RuleEdit,
): Promise<{ outcome: RuleSaved; document: RulesDocument | null }> => {
  const change = rulePreview(lens, edit);
  if (change.kind !== "change") return { outcome: { kind: change.kind }, document: null };
  const result = await send(version, change.rules);
  if (result.kind === "ok")
    return {
      outcome: { kind: "saved", moved: movedCount(change.moves) },
      document: result.document,
    };
  const text = outcomeMessage(result);
  if (text === null) throw new Error("a save that worked has nothing to report as failed");
  const notice = { text, reloadLabel: reloadLabelOf(result) };
  return result.kind === "stale"
    ? { outcome: { kind: "stale", notice }, document: result.current }
    : { outcome: { kind: "failed", notice }, document: null };
};
