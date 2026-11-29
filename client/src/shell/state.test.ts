import assert from "node:assert/strict";
import { test } from "node:test";

import type { Session } from "../api.ts";
import { shellReducer } from "./state.ts";
import type { ShellState } from "./state.ts";

const session: Session = { person: "alex", accounts: ["a1"], csrf: "token" };
const loading: ShellState = { kind: "loading" };

test("loading then signed in", () => {
  assert.deepEqual(
    shellReducer(loading, { kind: "session", result: { kind: "signed-in", session } }),
    { kind: "signed-in", session },
  );
});

test("loading then signed out", () => {
  assert.deepEqual(shellReducer(loading, { kind: "session", result: { kind: "signed-out" } }), {
    kind: "signed-out",
  });
});

test("loading then unavailable", () => {
  assert.deepEqual(shellReducer(loading, { kind: "session", result: { kind: "unavailable" } }), {
    kind: "unavailable",
  });
});

test("retry from unavailable is loading", () => {
  assert.deepEqual(shellReducer({ kind: "unavailable" }, { kind: "retry" }), { kind: "loading" });
});

test("retry from any other state changes nothing", () => {
  const states: ShellState[] = [loading, { kind: "signed-out" }, { kind: "signed-in", session }];
  for (const state of states) assert.equal(shellReducer(state, { kind: "retry" }), state);
});

test("signed-out from signed in drops the session", () => {
  const next = shellReducer({ kind: "signed-in", session }, { kind: "signed-out" });
  assert.deepEqual(next, { kind: "signed-out" });
  assert.equal(Object.hasOwn(next, "session"), false);
});

test("a session after signing in again is the new session", () => {
  const fresh: Session = { ...session, csrf: "fresh" };
  assert.deepEqual(
    shellReducer(
      { kind: "signed-out" },
      { kind: "session", result: { kind: "signed-in", session: fresh } },
    ),
    { kind: "signed-in", session: fresh },
  );
});
