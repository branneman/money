// What the Pots sheets share: a labelled field with its hint and its problem, said at the
// field, and the keys that end a sheet, Save (or Apply again, after the other person's save
// came first, with the words for it) and Cancel, over the line that says how the save went.
import type { ReactNode } from "react";

import { SaveStatus } from "../app/SaveStatus.tsx";
import { potsCopy } from "../copy.ts";
import { FieldProblem } from "../rules/FieldProblem.tsx";
import type { Notice } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";

export function Field({
  id,
  label,
  value,
  problem,
  hint,
  type = "text",
  amount = false,
  maxLength,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  problem: string | undefined;
  hint?: string;
  type?: "text" | "date";
  // An amount in euros: the phone offers its keypad for numbers.
  amount?: boolean;
  maxLength?: number;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  const described = [
    hint === undefined ? null : `${id}-hint`,
    problem === undefined ? null : `${id}-problem`,
  ].filter((part) => part !== null);
  return (
    <div className={sheet.label}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        inputMode={amount ? "decimal" : undefined}
        className={controls.field}
        value={value}
        maxLength={maxLength}
        min={min}
        max={max}
        aria-invalid={problem !== undefined}
        aria-describedby={described.length === 0 ? undefined : described.join(" ")}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className={sheet.hint}>
          {hint}
        </p>
      )}
      <FieldProblem id={`${id}-problem`} text={problem} />
    </div>
  );
}

export function SaveKeys({
  label,
  busy,
  again,
  ready = true,
  notice,
  onSave,
  onCancel,
  children,
}: {
  label: string;
  busy: boolean;
  again: boolean;
  // Whether Save can be pressed: a split saves only when it adds up.
  ready?: boolean;
  notice: Notice | null;
  onSave: () => void;
  onCancel: () => void;
  // Keys beside Save and Cancel.
  children?: ReactNode;
}) {
  return (
    <>
      {again ? <p className={sheet.hint}>{potsCopy.theirsEdit}</p> : null}
      <div className={sheet.actions}>
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={busy || !ready}
          onClick={onSave}
        >
          {again ? potsCopy.applyAgain : label}
        </button>
        <button type="button" className={controls.button} onClick={onCancel}>
          {potsCopy.cancel}
        </button>
        {children}
      </div>
      <SaveStatus
        message={notice?.text ?? null}
        problem={notice?.problem === true}
        reloadLabel={notice?.reloadLabel ?? null}
      />
    </>
  );
}
