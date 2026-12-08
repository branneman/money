// The categories in use as a select's options, as the categories screen lists them: one
// group after another in the fixed order, each group's categories by name. A long list of
// categories reads in a select as it does on that screen.
import type { Category } from "@money/shared";

import { categoriesCopy } from "../copy.ts";
import { groupsOf } from "./totals.ts";

export function CategoryOptions({ categories }: { categories: readonly Category[] }) {
  return groupsOf(categories).map(({ group, categories: members }) => (
    <optgroup key={group} label={categoriesCopy.groupNames[group]}>
      {members.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </optgroup>
  ));
}
