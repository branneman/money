// A counterparty read from the description, for a source that gives none of its own and
// asks for it in the configuration (counterparty_from_description). Some sources give a
// card payment no creditor at all, only a description line that starts with the shop's name.
import type { CounterpartyFallback } from "../config/config.ts";

// The text up to the first run of two or more whitespace characters.
export const DEFAULT_COUNTERPARTY_PATTERN = "^(.+?)\\s{2,}";

const compiled = new Map<string, RegExp>();

// Compiled once per pattern: the view reads every transaction on every request.
const regexpOf = (pattern: string): RegExp => {
  let regexp = compiled.get(pattern);
  if (regexp === undefined) {
    regexp = new RegExp(pattern, "u");
    compiled.set(pattern, regexp);
  }
  return regexp;
};

// What is wrong with a pattern, or null when it can be used. Never the pattern itself.
export const patternProblem = (
  pattern: string,
): "does not compile" | "must have exactly one capturing group" | null => {
  let groups: number;
  try {
    // Compiled on its own first: a trailing backslash would escape the `|` appended below.
    new RegExp(pattern, "u");
    // An alternative that matches the empty string makes exec return every group.
    groups = (new RegExp(`(?:${pattern})|`, "u").exec("") ?? []).length - 1;
  } catch {
    return "does not compile"; // the engine's message would quote the pattern
  }
  return groups === 1 ? null : "must have exactly one capturing group";
};

// The counterparty the fallback reads from the description's first line, or null.
export const fromDescription = (
  fallback: CounterpartyFallback | undefined,
  description: string,
): string | null => {
  if (fallback === undefined) return null;
  const pattern = fallback === true ? DEFAULT_COUNTERPARTY_PATTERN : fallback.pattern;
  const line = description.split("\n", 1)[0] ?? "";
  const captured = regexpOf(pattern).exec(line)?.[1];
  const name = captured?.replace(/\s+/gu, " ").trim() ?? "";
  return name === "" ? null : name;
};
