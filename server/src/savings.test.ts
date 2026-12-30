import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import type { ArchiveRecord } from "@money/shared";
import { anImportRaw, anImportRecord } from "@money/shared/testing";

import { savingsConfig, savingsRecords, SAVINGS_IBAN, writeRecords } from "../testing/world.ts";
import { savingsOf } from "./savings.ts";

const withArchive = async (
  records: readonly ArchiveRecord[],
  run: (dataDir: string) => Promise<void>,
): Promise<void> => {
  const dir = await mkdtemp(join(tmpdir(), "savings-"));
  try {
    await writeRecords(dir, records);
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test("the movements of a savings account come from every account, and nothing else does", async () => {
  await withArchive(savingsRecords(), async (dataDir) => {
    assert.deepEqual(await savingsOf(dataDir, await savingsConfig(), ["bnka-savings"]), {
      "bnka-savings": [
        {
          date: "2026-10-05",
          amount: 25000,
          ref: { account: "bnka-solo", source: "api", id: "solo-save" },
          other: "bnka-solo",
        },
        {
          date: "2026-10-20",
          amount: -12000,
          ref: { account: "bnka-shared", source: "api", id: "shared-take" },
          other: "bnka-shared",
        },
      ],
    });
  });
});

// The API covers bnka-solo from its first row, 2026-10-01, so the imported copy of the deposit
// is not shown. Cut to the rows against the savings account first, the API would seem to start
// only at the deposit, and the copy would count twice.
test("an account is taken whole, so a row both the import and the API hold is one movement", async () => {
  const imported = anImportRecord({
    account: "bnka-solo",
    id: "000000000000000099",
    date: "2026-10-03",
    raw: anImportRaw({
      Account: "NL00BNKA0000000001",
      Sequence: "000000000000000099",
      Booked: "2026-10-03",
      "Value date": "2026-10-03",
      Amount: "-250,00",
      "Counterparty account": SAVINGS_IBAN,
    }),
  });
  await withArchive([...savingsRecords(), imported], async (dataDir) => {
    const movements = await savingsOf(dataDir, await savingsConfig(), ["bnka-savings"]);
    assert.deepEqual(
      movements["bnka-savings"].map((movement) => movement.ref.id),
      ["solo-save", "shared-take"],
    );
  });
});

test("no savings accounts asked for is no movements", async () => {
  await withArchive(savingsRecords(), async (dataDir) => {
    assert.deepEqual(await savingsOf(dataDir, await savingsConfig(), []), {});
  });
});
