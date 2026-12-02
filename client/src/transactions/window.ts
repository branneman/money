// The part of the result that is drawn: the first `count` rows across the groups, in order.
// A group drawn in part keeps its count and total, which cover the whole group.
import type { Group } from "./query.ts";

export const drawnGroups = (groups: readonly Group[], count: number): Group[] => {
  const drawn: Group[] = [];
  let left = count;
  for (const group of groups) {
    if (left <= 0) break;
    const rows = group.rows.slice(0, left);
    drawn.push({ ...group, rows });
    left -= rows.length;
  }
  return drawn;
};
