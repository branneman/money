// Two people at one bank: each gives their own consent, both consents cover the joint
// account, and the configuration says which one fetches it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";

import {
  booked,
  makeWorld,
  SAM_IBAN,
  twoConsentAspsps,
  twoConsentConfig,
} from "../../testing/world.ts";
import type { World } from "../../testing/world.ts";

const CURRENT = "NL00BNKA0000000001";
const JOINT = "NL00BNKA0000000002";

const start = async (t: TestContext): Promise<World> => {
  const world = await makeWorld({ config: twoConsentConfig(), aspsps: twoConsentAspsps() });
  t.after(world.cleanup);
  world.add(CURRENT, booked("c1", "2026-02-20"));
  world.add(JOINT, booked("j1", "2026-02-20"));
  world.add(SAM_IBAN, booked("s1", "2026-02-20"));
  return world;
};
const printed = (world: World): string => world.lines.join("\n");
// Each person approves what they can see at the bank.
const asAlex = (world: World): void => {
  world.paste = (url) => world.bank.approve(url, { only: [CURRENT, JOINT] });
};
const asSam = (world: World): void => {
  world.paste = (url) => world.bank.approve(url, { only: [JOINT, SAM_IBAN] });
};
const fetchedAccounts = (world: World): string[] =>
  world.lines
    .filter((line) => line.startsWith("fetching "))
    .map((line) => /account=(\S+)/.exec(line)?.[1] ?? "");

test("a consent covering a joint account set to the other consent stores only its own accounts", async (t) => {
  const world = await start(t);
  asSam(world);
  assert.equal(await world.run("auth", "bnka", "sam"), 0);
  const state = await world.state("bnka", "sam");
  assert.deepEqual(Object.keys(state?.accounts ?? {}), ["bnka-sam"]);
  assert.match(printed(world), /authorised bank=bnka consent=sam accounts=1 ignored=1 /);
  assert.equal(world.transactionRequests().length, 1);
  assert.deepEqual(fetchedAccounts(world), ["bnka-sam"]);
  assert.deepEqual(await world.state("bnka", "alex"), null);
});

test("a second consent at a bank leaves the first one's session alone", async (t) => {
  const world = await start(t);
  asAlex(world);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  const alexFile = join(world.stateDir, "bnka.alex.json");
  const before = await readFile(alexFile, "utf8");

  world.at("2026-03-01T04:00:00Z");
  asSam(world);
  assert.equal(await world.run("auth", "bnka", "sam"), 0);
  assert.equal(await readFile(alexFile, "utf8"), before);
  assert.equal(world.bank.requests.filter((request) => request.method === "DELETE").length, 0);

  // And the first consent still fetches.
  world.paste = (url) => world.bank.approve(url);
  assert.equal(await world.run("auth", "bnkb", "sam"), 0);
  world.at("2026-03-02T03:00:00Z");
  world.lines.length = 0;
  assert.equal(await world.run("sync"), 0);
  assert.deepEqual(fetchedAccounts(world), [
    "bnka-current",
    "bnka-joint",
    "bnka-sam",
    "bnkb-current",
  ]);
});

test("a joint account is fetched once a night, through the consent the configuration names", async (t) => {
  const world = await start(t);
  // Both consents cover every account of the bank, the joint one included.
  await world.openSession("bnka", "alex");
  await world.openSession("bnka", "sam");
  await world.openSession("bnkb", "sam");
  assert.deepEqual(Object.keys((await world.state("bnka", "sam"))?.accounts ?? {}), ["bnka-sam"]);
  assert.equal(await world.run("sync"), 1);
  // A first success needs auth; what matters here is what was asked for, and how often.
  assert.equal(world.transactionRequests().length, 4);
  assert.deepEqual(fetchedAccounts(world), [
    "bnka-current",
    "bnka-joint",
    "bnka-sam",
    "bnkb-current",
  ]);
});

test("consents at one bank fail separately: an expired one stops only its own accounts", async (t) => {
  const world = await start(t);
  asAlex(world);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  // Sam comes later, so her consent outlasts his.
  world.at("2026-08-01T03:00:00Z");
  asSam(world);
  assert.equal(await world.run("auth", "bnka", "sam"), 0);
  await world.openSession("bnkb", "sam");

  world.at("2026-09-01T03:00:00Z");
  world.lines.length = 0;
  assert.equal(await world.run("sync"), 1);
  assert.match(printed(world), /^bnka alex: the consent has expired\. Run: auth bnka alex$/m);
  assert.deepEqual(fetchedAccounts(world), ["bnka-sam", "bnkb-current"]);
  assert.match(printed(world), /^failed: bnka alex, bnkb-current$/m);
});

test("a consent that is gone stops only its own accounts, not the other consent's at the bank", async (t) => {
  const world = await start(t);
  asAlex(world);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  asSam(world);
  assert.equal(await world.run("auth", "bnka", "sam"), 0);
  await world.openSession("bnkb", "sam");

  world.at("2026-03-02T03:00:00Z");
  world.lines.length = 0;
  // The night's first request is for alex's first account.
  world.bank.failRequest(1, { status: 401, error: "REVOKED_SESSION" });
  assert.equal(await world.run("sync"), 1);
  assert.match(printed(world), /^bnka alex: the consent is gone\. Run: auth bnka alex$/m);
  assert.deepEqual(fetchedAccounts(world), ["bnka-current", "bnka-sam", "bnkb-current"]);
  assert.match(printed(world), /^failed: bnka-current, bnka-joint, bnkb-current$/m);
});

test("status reports each consent of a bank on its own", async (t) => {
  const world = await start(t);
  await world.openSession("bnka", "alex");
  world.at("2026-03-20T03:00:00Z");
  await world.openSession("bnka", "sam");
  await world.openSession("bnkb", "sam");

  world.at("2026-08-20T03:00:00Z");
  world.lines.length = 0;
  assert.equal(await world.run("status"), 1);
  assert.deepEqual(world.lines, [
    "bnka alex: the consent lasts until 2026-08-28, 8 days from now. Run: auth bnka alex",
    "  bnka-current: never fetched in full",
    "  bnka-joint: never fetched in full",
    "bnka sam: the consent lasts until 2026-09-16, 27 days from now",
    "  bnka-sam: never fetched in full",
    "bnkb sam: the consent lasts until 2026-09-16, 27 days from now",
    "  bnkb-current: never fetched in full",
  ]);
});
