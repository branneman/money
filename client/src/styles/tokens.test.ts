import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

/** The declarations of the block that opens with `selector`, as name to raw value. */
const declarationsOf = (selector: string): Map<string, string> => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `no block for ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const body = css.slice(open + 1, close).replace(/\/\*[\s\S]*?\*\//g, "");
  const found = new Map<string, string>();
  for (const match of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    found.set(match[1], match[2].trim());
  }
  return found;
};

const primitives = declarationsOf(":root");
const light = declarationsOf(':root[data-theme="light"]');
const darkSystem = declarationsOf(':root:not([data-theme="light"])');
const darkChosen = declarationsOf(':root[data-theme="dark"]');

/** A value with its var() references followed down to the primitive layer. */
const resolve = (value: string): string => {
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  if (reference === null) return value;
  const next = primitives.get(reference[1]);
  assert.ok(next !== undefined, `unknown primitive ${reference[1]}`);
  return resolve(next);
};

const colourOf = (theme: Map<string, string>, name: string): string => {
  const value = theme.get(name);
  assert.ok(value !== undefined, `${name} is not declared`);
  return resolve(value);
};

type Rgb = readonly [number, number, number];

const parseHex = (hex: string): Rgb => {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `not a six-digit hex: ${hex}`);
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as unknown as Rgb;
};

const linear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const luminance = (hex: string): number => {
  const [r, g, b] = parseHex(hex).map(linear) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string): number => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/** OKLCH from sRGB, by Bjorn Ottosson's OKLab matrices. */
const oklch = (hex: string): { chroma: number; hue: number } => {
  const [r, g, b] = parseHex(hex).map(linear) as unknown as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    chroma: Math.hypot(a, bb),
    hue: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
};

const themes: readonly (readonly [string, Map<string, string>])[] = [
  ["light", light],
  ["dark by the system", darkSystem],
  ["dark by choice", darkChosen],
];

const pairs = (names: readonly string[], grounds: readonly string[], minimum: number): void => {
  for (const [label, theme] of themes) {
    for (const name of names) {
      for (const ground of grounds) {
        const ratio = contrast(colourOf(theme, name), colourOf(theme, ground));
        assert.ok(
          ratio >= minimum,
          `${label}: ${name} on ${ground} is ${ratio.toFixed(2)}, below ${minimum}`,
        );
      }
    }
  }
};

describe("tokens", () => {
  it("declares the same dark tokens whether the system or the reader asks", () => {
    assert.ok(darkChosen.size > 0);
    assert.deepEqual([...darkSystem].sort(), [...darkChosen].sort());
  });

  it("declares the same tokens in light and in dark", () => {
    assert.deepEqual([...light.keys()].sort(), [...darkChosen.keys()].sort());
  });

  it("keeps the signal and the ink on it the same in both themes", () => {
    assert.equal(colourOf(light, "--color-signal").toLowerCase(), "#f5a623");
    assert.equal(colourOf(darkChosen, "--color-signal").toLowerCase(), "#f5a623");
    assert.equal(colourOf(light, "--color-on-signal").toLowerCase(), "#1e1e1e");
    assert.equal(colourOf(darkChosen, "--color-on-signal").toLowerCase(), "#1e1e1e");
  });

  it("gives text, muted text and money in 4.5:1 on ground and on panel", () => {
    pairs(
      ["--color-ink", "--color-ink-muted", "--color-in"],
      ["--color-ground", "--color-panel"],
      4.5,
    );
  });

  it("gives the bar's text 4.5:1 on the bar and on its keys", () => {
    pairs(["--color-on-bar", "--color-on-bar-muted"], ["--color-bar", "--color-bar-key"], 4.5);
  });

  it("gives the ink on the signal 4.5:1", () => {
    pairs(["--color-on-signal"], ["--color-signal"], 4.5);
  });

  it("gives the field edge and the focus ring 3:1 on ground and on panel", () => {
    pairs(["--color-field-edge", "--color-focus"], ["--color-ground", "--color-panel"], 3);
  });

  it("has no red and no green in either layer", () => {
    const values = [primitives, light, darkSystem, darkChosen].flatMap((layer) =>
      [...layer].map(([name, value]) => [name, resolve(value)] as const),
    );
    let checked = 0;
    for (const [name, value] of values) {
      if (!value.startsWith("#")) continue;
      checked += 1;
      const { chroma, hue } = oklch(value);
      for (const forbidden of [29, 142]) {
        const distance = Math.min(Math.abs(hue - forbidden), 360 - Math.abs(hue - forbidden));
        assert.ok(
          chroma <= 0.08 || distance > 20,
          `${name} ${value} is near hue ${forbidden} (hue ${hue.toFixed(0)}, chroma ${chroma.toFixed(2)})`,
        );
      }
    }
    assert.ok(checked > 10);
  });
});
