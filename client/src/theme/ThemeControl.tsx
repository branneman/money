// The theme override: system, light or dark, remembered on this device. A native select,
// so it is accessible and works by touch with no widget of its own.
import { useState } from "react";
import type { ChangeEvent } from "react";

import { labels } from "../copy.ts";
import controls from "../ui/controls.module.css";
import { applyChoice, readChoice, writeChoice } from "./theme.ts";
import type { ThemeChoice } from "./theme.ts";

const CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "system", label: labels.system },
  { value: "light", label: labels.light },
  { value: "dark", label: labels.dark },
];

// A getter, since even reaching localStorage can throw when storage is blocked.
const storage = (): Storage => globalThis.localStorage;

const choiceOf = (value: string): ThemeChoice => {
  const found = CHOICES.find((choice) => choice.value === value);
  if (found === undefined) throw new Error(`the theme control has no choice ${value}`);
  return found.value;
};

export function ThemeControl() {
  const [choice, setChoice] = useState<ThemeChoice>(() => readChoice(storage));

  const change = (event: ChangeEvent<HTMLSelectElement>): void => {
    const next = choiceOf(event.currentTarget.value);
    // With storage blocked the choice lasts only for this page, which is all it can do.
    writeChoice(storage, next);
    applyChoice(document.documentElement, next);
    setChoice(next);
  };

  return (
    <label>
      <span className="visually-hidden">{labels.theme}</span>
      <select className={controls.select} value={choice} onChange={change}>
        {CHOICES.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
