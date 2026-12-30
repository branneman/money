// Move between pots, in a sheet: from and to, each a pot open today or Not in a pot, the
// amount, the day (today, never before the start nor after today) and a note of one line if
// they like. Escape and Back close it unsaved.
import { useId, useState } from "react";

import { potsCopy } from "../copy.ts";
import { FieldProblem } from "../rules/FieldProblem.tsx";
import type { Notice } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { moveProblems } from "./editing.ts";
import type { MoveForm } from "./editing.ts";
import { Field, SaveKeys } from "./Field.tsx";

// A pot to move from or to, with what it holds, as the select offers it.
export type MoveChoice = { id: string; label: string };

export function MoveSheet({
  choices,
  start,
  today,
  busy,
  again,
  notice,
  onMove,
  onClose,
  returnFocus,
}: {
  // The pots open today, then Not in a pot (NOT_IN_A_POT).
  choices: readonly MoveChoice[];
  start: string;
  today: string;
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  onMove: (form: MoveForm) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState<MoveForm>({
    from: "",
    to: "",
    amount: "",
    date: today,
    note: "",
  });
  const [tried, setTried] = useState(false);
  const found = moveProblems(form, start, today);
  const problems = tried ? found : {};
  const set = (changes: Partial<MoveForm>): void => setForm({ ...form, ...changes });

  const submit = async (): Promise<void> => {
    setTried(true);
    if (Object.keys(found).length > 0) return;
    if (await onMove(form)) onClose();
  };

  const select = (key: "from" | "to", label: string) => (
    <div className={sheet.label}>
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <select
        id={`${id}-${key}`}
        className={controls.select}
        value={form[key]}
        aria-invalid={problems[key] !== undefined}
        aria-describedby={problems[key] === undefined ? undefined : `${id}-${key}-problem`}
        onChange={(event) => set({ [key]: event.target.value })}
      >
        <option value="">{potsCopy.choosePot}</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      <FieldProblem id={`${id}-${key}-problem`} text={problems[key]} />
    </div>
  );

  return (
    <Sheet title={potsCopy.moveTitle} closable={false} onClose={onClose} returnFocus={returnFocus}>
      {select("from", potsCopy.fromField)}
      {select("to", potsCopy.toField)}
      <Field
        id={`${id}-amount`}
        label={potsCopy.amountField}
        value={form.amount}
        amount
        hint={potsCopy.amountHint}
        problem={problems.amount}
        onChange={(amount) => set({ amount })}
      />
      <Field
        id={`${id}-date`}
        label={potsCopy.dateField}
        type="date"
        value={form.date}
        min={start}
        max={today}
        problem={problems.date}
        onChange={(date) => set({ date })}
      />
      <Field
        id={`${id}-note`}
        label={potsCopy.noteField}
        value={form.note}
        hint={potsCopy.noteHint}
        // Twice the limit, so a longer note pasted in is told it is too long, at the field.
        maxLength={400}
        problem={problems.note}
        onChange={(note) => set({ note })}
      />
      <SaveKeys
        label={potsCopy.moveDone}
        busy={busy}
        again={again}
        notice={notice}
        onSave={() => void submit()}
        onCancel={onClose}
      />
    </Sheet>
  );
}
