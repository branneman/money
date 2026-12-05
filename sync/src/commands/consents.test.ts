// Two people at one bank: each gives their own consent, both consents cover the joint
// account, and the configuration says which one fetches it.
import assert from "node:assert/strict";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";

import {
  booked,
  makeWorld,
  SAM_IBAN,
  twoConsentAspsps,
  twoConsentConfig,
  worldConfig,
} from "../../testing/world.ts";
import type { World } from "../../testing/world.ts";
import { readState, writeState } from "../state.ts";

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

// State from before consents were per person.
const OLD_STATE =
  "bnka: state from before consents were per person is stored for this bank. Rename bnka.json to bnka.<consent>.json, for the consent it was given under, and run auth for the bank's other consents.";

test("old state stops auth before the user is sent to the bank", async (t) => {
  const world = await start(t);
  await writeFile(join(world.stateDir, "bnka.json"), "{}");
  assert.equal(await world.run("auth", "bnka", "alex"), 1);
  assert.equal(printed(world), OLD_STATE);
  assert.equal(world.bank.requests.length, 0);
});

test("old state fails every consent of its bank, and the other bank is synced", async (t) => {
  const world = await start(t);
  assert.equal(await world.run("auth", "bnkb", "sam"), 0);
  await writeFile(join(world.stateDir, "bnka.json"), "{}");
  world.at("2026-03-02T03:00:00Z");
  world.lines.length = 0;
  assert.equal(await world.run("sync"), 1);
  assert.equal(world.lines.filter((line) => line === OLD_STATE).length, 1);
  assert.deepEqual(fetchedAccounts(world), ["bnkb-current"]);
  assert.match(printed(world), /^failed: bnka alex, bnka sam$/m);
});

test("old state fails status", async (t) => {
  const world = await start(t);
  await world.openSession("bnka", "alex");
  await world.openSession("bnka", "sam");
  await world.openSession("bnkb", "sam");
  await writeFile(join(world.stateDir, "bnka.json"), "{}");
  assert.equal(await world.run("status"), 1);
  assert.equal(world.lines[0], OLD_STATE);
  assert.ok(!printed(world).includes("bnka alex:"));
  assert.match(printed(world), /^bnkb sam: the consent lasts until/m);
});

test("a leftover file of a bank with nothing to fetch is ignored", async (t) => {
  const config = worldConfig();
  delete config.banks.bnkb.consents;
  config.accounts["bnkb-current"] = { bank: "bnkb", iban: "NL00BNKB0000000001", closed: true };
  const world = await makeWorld({ config });
  t.after(world.cleanup);
  const leftover = join(world.stateDir, "bnkb.json");
  await writeFile(leftover, "not what this version writes");
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  world.at("2026-03-02T03:00:00Z");
  assert.equal(await world.run("sync"), 0);
  assert.equal(await world.run("status"), 0);
  assert.equal(await readFile(leftover, "utf8"), "not what this version writes");
});

test("a renamed old file is a consent's state, and the next night asks for a dated window", async (t) => {
  const world = await makeWorld();
  t.after(world.cleanup);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  assert.equal(await world.run("auth", "bnkb", "sam"), 0);
  // What the version before this one left: the same state, under the bank's name.
  const named = join(world.stateDir, "bnka.alex.json");
  const old = join(world.stateDir, "bnka.json");
  await rename(named, old);
  world.at("2026-03-02T03:00:00Z");
  assert.equal(await world.run("sync"), 1);

  await rename(old, named);
  world.bank.requests.length = 0;
  world.lines.length = 0;
  assert.equal(await world.run("sync"), 0);
  const queries = world.transactionRequests().map((request) => request.query);
  assert.equal(queries.length, 3);
  for (const query of queries) {
    assert.equal(query.strategy, undefined);
    assert.equal(typeof query.date_from, "string");
  }
});

test("an entry for an account set to another consent is ignored", async (t) => {
  const world = await start(t);
  asAlex(world);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  asSam(world);
  assert.equal(await world.run("auth", "bnka", "sam"), 0);
  world.paste = (url) => world.bank.approve(url);
  assert.equal(await world.run("auth", "bnkb", "sam"), 0);
  // As a renamed file from before could hold: sam's account, in alex's state.
  const ref = { bank: "bnka", consent: "alex" };
  const state = await readState(world.stateDir, ref);
  assert.ok(state !== null);
  state.accounts["bnka-sam"] = { uid: "a-uid-from-an-older-consent", missing: [] };
  await writeState(world.stateDir, ref, state);

  world.at("2026-03-02T03:00:00Z");
  world.bank.requests.length = 0;
  world.lines.length = 0;
  assert.equal(await world.run("sync"), 0);
  assert.deepEqual(fetchedAccounts(world), [
    "bnka-current",
    "bnka-joint",
    "bnka-sam",
    "bnkb-current",
  ]);
  assert.ok(world.bank.requests.every((request) => !request.path.includes("older-consent")));
});

const deletes = (world: World): number =>
  world.bank.requests.filter((request) => request.method === "DELETE").length;

test("a refused auth handed back the other consent's session leaves it open", async (t) => {
  const world = await start(t);
  asAlex(world);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  world.paste = (url) => world.bank.approve(url);
  assert.equal(await world.run("auth", "bnkb", "sam"), 0);

  // The bank still has alex logged in, and hands back his session to sam, which does not
  // cover her account.
  world.paste = (url) => world.bank.approve(url, { same: true });
  world.lines.length = 0;
  assert.equal(await world.run("auth", "bnka", "sam"), 1);
  assert.match(printed(world), /^bnka-sam: the consent does not cover it$/m);
  assert.doesNotMatch(printed(world), /closed again|was not closed/);
  assert.equal(deletes(world), 0);

  // Alex's consent still fetches.
  world.at("2026-03-02T03:00:00Z");
  world.lines.length = 0;
  assert.equal(await world.run("sync"), 1);
  assert.doesNotMatch(printed(world), /consent is gone/);
  assert.deepEqual(fetchedAccounts(world), ["bnka-current", "bnka-joint", "bnkb-current"]);
});

test("a renewal does not close a session another consent of the bank still stores", async (t) => {
  const world = await start(t);
  // Alex's consent covers every account, and the bank hands it to sam as well.
  world.paste = (url) => world.bank.approve(url);
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  world.paste = (url) => world.bank.approve(url, { same: true });
  assert.equal(await world.run("auth", "bnka", "sam"), 0);
  const shared = (await world.state("bnka", "sam"))?.session_id;
  assert.equal(shared, (await world.state("bnka", "alex"))?.session_id);

  // Alex renews with a new session; sam's consent still fetches through the old one.
  world.at("2026-03-01T12:00:00Z");
  world.paste = (url) => world.bank.approve(url);
  world.bank.requests.length = 0;
  assert.equal(await world.run("auth", "bnka", "alex"), 0);
  assert.equal(deletes(world), 0);
  assert.equal((await world.state("bnka", "sam"))?.session_id, shared);
});

test("auth with a bank and no consent lists the consents, and takes no lock", async (t) => {
  const world = await start(t);
  // A live run holds the lock; asking which consents there are does not wait for it.
  await writeFile(join(world.stateDir, "lock"), "999\n");
  world.alive.add(999);
  for (const argv of [
    ["auth", "bnka"],
    ["auth", "bnka", "--show-ibans"],
  ]) {
    world.lines.length = 0;
    assert.equal(await world.run(...argv), 1);
    assert.equal(
      printed(world),
      "auth needs a consent: auth bnka <consent>, where <consent> is one of: alex, sam",
    );
  }
  assert.equal(world.bank.requests.length, 0);
});

test("auth with an unknown bank and no consent is refused without repeating it", async (t) => {
  const world = await start(t);
  assert.equal(await world.run("auth", "nowhere"), 1);
  assert.equal(printed(world), "that bank is not in the configuration");
});

test("auth with a bank that lists no consents says there is nothing to authorise", async (t) => {
  const config = worldConfig();
  delete config.banks.bnkb.consents;
  config.accounts["bnkb-current"] = { bank: "bnkb", iban: "NL00BNKB0000000001", closed: true };
  const world = await makeWorld({ config });
  t.after(world.cleanup);
  assert.equal(await world.run("auth", "bnkb"), 1);
  assert.equal(printed(world), "bnkb has no consents configured, so there is nothing to authorise");
});
