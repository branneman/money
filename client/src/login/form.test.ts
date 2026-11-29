import assert from "node:assert/strict";
import { test } from "node:test";

import { messageOf } from "../copy.ts";
import { canSubmit, formReducer } from "./form.ts";
import type { FormState } from "./form.ts";

const idle: FormState = { status: "idle" };
const submitting: FormState = { status: "submitting" };

const limitedFor = (retryAfter: number | null): FormState =>
  formReducer(submitting, { kind: "result", result: { kind: "limited", retryAfter } });

test("submit from idle is submitting", () => {
  assert.deepEqual(formReducer(idle, { kind: "submit" }), submitting);
});

test("submit while submitting changes nothing, and canSubmit is false", () => {
  assert.equal(formReducer(submitting, { kind: "submit" }), submitting);
  assert.equal(canSubmit(submitting, "alex", "a long password"), false);
});

test("canSubmit is false with an empty username or password", () => {
  assert.equal(canSubmit(idle, "", "a long password"), false);
  assert.equal(canSubmit(idle, "alex", ""), false);
  assert.equal(canSubmit(idle, "", ""), false);
  assert.equal(canSubmit(idle, "alex", "a long password"), true);
});

test("canSubmit is true again after any answer", () => {
  const answered: FormState[] = [
    { status: "refused" },
    { status: "limited", retryAfter: 45 },
    { status: "unavailable" },
  ];
  for (const state of answered) assert.equal(canSubmit(state, "alex", "a long password"), true);
});

test("a refused result shows the refused message", () => {
  const state = formReducer(submitting, { kind: "result", result: { kind: "refused" } });
  assert.deepEqual(state, { status: "refused" });
  assert.equal(messageOf(state), "That username and password don't match.");
});

test("limited with 45, 300 and null seconds", () => {
  assert.equal(messageOf(limitedFor(45)), "Too many attempts. Try again in a minute.");
  assert.equal(messageOf(limitedFor(300)), "Too many attempts. Try again in 5 minutes.");
  assert.equal(messageOf(limitedFor(null)), "Too many attempts. Try again later.");
});

test("limited rounds up to whole minutes, and 60 seconds or fewer is a minute", () => {
  assert.equal(messageOf(limitedFor(60)), "Too many attempts. Try again in a minute.");
  assert.equal(messageOf(limitedFor(61)), "Too many attempts. Try again in 2 minutes.");
  assert.equal(messageOf(limitedFor(0)), "Too many attempts. Try again in a minute.");
});

test("an unavailable result shows the unavailable message", () => {
  const state = formReducer(submitting, { kind: "result", result: { kind: "unavailable" } });
  assert.deepEqual(state, { status: "unavailable" });
  assert.equal(messageOf(state), "The app can't be reached right now.");
});

const afterOk = formReducer(submitting, { kind: "result", result: { kind: "ok" } });

test("an ok result stays submitting until the session check answers", () => {
  assert.deepEqual(afterOk, submitting);
  assert.equal(canSubmit(afterOk, "alex", "a long password"), false);
  assert.equal(formReducer(afterOk, { kind: "edit" }), afterOk);
});

test("a session check that answers signed out after ok says the session was not kept", () => {
  const state = formReducer(afterOk, { kind: "session", result: { kind: "signed-out" } });
  assert.deepEqual(state, { status: "not-kept" });
  assert.equal(
    messageOf(state),
    "Logged in, but this browser didn't keep the session. Allow cookies for this site and try again.",
  );
  assert.equal(canSubmit(state, "alex", "a long password"), true);
  assert.deepEqual(formReducer(state, { kind: "edit" }), idle);
});

test("a session check that answers unavailable after ok shows the unavailable message", () => {
  const state = formReducer(afterOk, { kind: "session", result: { kind: "unavailable" } });
  assert.deepEqual(state, { status: "unavailable" });
  assert.equal(messageOf(state), "The app can't be reached right now.");
});

test("a session check that answers signed in after ok is idle, with no message", () => {
  const session = { person: "alex", accounts: ["a1"], csrf: "token" };
  const state = formReducer(afterOk, { kind: "session", result: { kind: "signed-in", session } });
  assert.deepEqual(state, idle);
  assert.equal(messageOf(state), null);
});

test("a session answer with no login on its way changes nothing", () => {
  const refused: FormState = { status: "refused" };
  assert.equal(formReducer(refused, { kind: "session", result: { kind: "signed-out" } }), refused);
});

test("idle and submitting show no message", () => {
  assert.equal(messageOf(idle), null);
  assert.equal(messageOf(submitting), null);
});

test("edit after refused is idle", () => {
  assert.deepEqual(formReducer({ status: "refused" }, { kind: "edit" }), idle);
});

test("edit clears a limited or unavailable message too", () => {
  assert.deepEqual(formReducer({ status: "limited", retryAfter: null }, { kind: "edit" }), idle);
  assert.deepEqual(formReducer({ status: "unavailable" }, { kind: "edit" }), idle);
});

test("edit while submitting or idle changes nothing", () => {
  assert.equal(formReducer(submitting, { kind: "edit" }), submitting);
  assert.equal(formReducer(idle, { kind: "edit" }), idle);
});
