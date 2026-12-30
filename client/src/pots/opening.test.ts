import assert from "node:assert/strict";
import { test } from "node:test";

import { parseAmountText } from "../transactions/filters.ts";
import { viewForDraw } from "./opening.ts";

test("a draw opens Transactions on its row: the account, the day and the transfer's size", () => {
  const view = viewForDraw(
    {
      of: { account: "bnkb-joint", source: "api", id: "20260717-1" },
      from: [
        { pot: "pt-irregular1", amount: 100000 },
        { pot: null, amount: 50050 },
      ],
    },
    "2026-07-17",
  );
  assert.deepEqual(view.filters.accounts, ["bnkb-joint"]);
  assert.equal(view.filters.from, "2026-07-17");
  assert.equal(view.filters.to, "2026-07-17");
  // The amounts in force come from the text, as the screen reads it.
  assert.equal(parseAmountText(view.amountText.min), 150050);
  assert.equal(parseAmountText(view.amountText.max), 150050);
  assert.equal(view.filters.amountMin, null);
  assert.equal(view.filters.amountMax, null);
});
