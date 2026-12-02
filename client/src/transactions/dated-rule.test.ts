import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category } from "@money/shared";
import { datedRule, defaultTakesFrom } from "./dated-rule.ts";

test("datedRule puts the dates and takes_from in match", () => {
  assert.deepEqual(
    datedRule({
      id: "r-aaaaaaaa",
      name: "Holiday",
      from: "2025-07-12",
      to: "2025-07-20",
      category: "c-holiday1",
      takesFrom: ["c-a", "uncategorised"],
    }),
    {
      id: "r-aaaaaaaa",
      name: "Holiday",
      category: "c-holiday1",
      match: {
        date_from: "2025-07-12",
        date_to: "2025-07-20",
        takes_from: ["c-a", "uncategorised"],
      },
    },
  );
});

test("defaultTakesFrom: day-to-day categories in use, then uncategorised", () => {
  const c = (id: string, group: Category["group"], extra: Partial<Category> = {}): Category => ({
    id,
    name: id,
    description: "",
    group,
    ...extra,
  });
  assert.deepEqual(
    defaultTakesFrom([
      c("c-1", "day-to-day"),
      c("c-2", "fixed-costs"),
      c("c-3", "day-to-day", { deleted: true }),
      c("c-4", "day-to-day", { merged_into: "c-1" }),
      c("c-5", "day-to-day"),
    ]),
    ["c-1", "c-5", "uncategorised"],
  );
});
