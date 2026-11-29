import assert from "node:assert/strict";
import { test } from "node:test";
import {
  THEME_KEY,
  applyChoice,
  effectiveTheme,
  readChoice,
  themeAttribute,
  writeChoice,
} from "./theme.ts";
import type { ThemeChoice } from "./theme.ts";

const storing = (value: string | null) => () => ({ getItem: () => value });
const blocked = () => new DOMException("blocked", "SecurityError");

test("a stored light or dark is that choice", () => {
  assert.equal(readChoice(storing("light")), "light");
  assert.equal(readChoice(storing("dark")), "dark");
});

test("nothing stored is system", () => {
  assert.equal(readChoice(storing(null)), "system");
});

test("a stored value it does not know is system", () => {
  for (const value of ["blue", "", "Light"]) {
    assert.equal(readChoice(storing(value)), "system");
  }
});

test("a storage getter that throws is system", () => {
  assert.equal(
    readChoice(() => {
      throw blocked();
    }),
    "system",
  );
});

test("getItem that throws is system", () => {
  assert.equal(
    readChoice(() => ({
      getItem: () => {
        throw blocked();
      },
    })),
    "system",
  );
});

test("writing light stores it, writing system removes the key", () => {
  const calls: string[] = [];
  const storage = {
    setItem: (key: string, value: string) => calls.push(`set ${key}=${value}`),
    removeItem: (key: string) => calls.push(`remove ${key}`),
  };
  assert.equal(
    writeChoice(() => storage, "light"),
    true,
  );
  assert.equal(
    writeChoice(() => storage, "system"),
    true,
  );
  assert.deepEqual(calls, [`set ${THEME_KEY}=light`, `remove ${THEME_KEY}`]);
});

test("setItem that throws is false, not an exception", () => {
  const storage = {
    setItem: () => {
      throw blocked();
    },
    removeItem: () => {
      throw blocked();
    },
  };
  assert.equal(
    writeChoice(() => storage, "dark"),
    false,
  );
  assert.equal(
    writeChoice(() => storage, "system"),
    false,
  );
  assert.equal(
    writeChoice(() => {
      throw blocked();
    }, "dark"),
    false,
  );
});

test("the attribute is null for system", () => {
  assert.equal(themeAttribute("system"), null);
  assert.equal(themeAttribute("light"), "light");
  assert.equal(themeAttribute("dark"), "dark");
});

test("effectiveTheme follows the system only for system", () => {
  const expected: [ThemeChoice, boolean, "light" | "dark"][] = [
    ["system", false, "light"],
    ["system", true, "dark"],
    ["light", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["dark", true, "dark"],
  ];
  for (const [choice, prefersDark, theme] of expected) {
    assert.equal(effectiveTheme(choice, prefersDark), theme);
  }
});

test("applyChoice deletes the attribute for system", () => {
  const root: { dataset: DOMStringMap } = { dataset: {} };
  applyChoice(root, "dark");
  assert.equal(root.dataset["theme"], "dark");
  applyChoice(root, "system");
  assert.equal("theme" in root.dataset, false);
});
