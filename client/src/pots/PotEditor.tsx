// Add a pot, or edit one of their own, in a sheet: its name, what it takes each month and the
// most it fills to, saved as the plan from this month. Escape and Back close it unsaved.
import type { Pot } from "@money/shared";
import { useId, useState } from "react";

import { potsCopy } from "../copy.ts";
import { formatMonthName } from "../format.ts";
import { calendarMonth } from "../totals/months.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { potProblems } from "./editing.ts";
import type { PotForm } from "./editing.ts";
import { Field, SaveKeys } from "./Field.tsx";

export function PotEditor({
  pot,
  initial,
  today,
  busy,
  again,
  notice,
  onSave,
  onClose,
  returnFocus,
}: {
  // The pot edited, or null for a new one.
  pot: Pot | null;
  initial: PotForm;
  today: string;
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  // Saves the fields; true when they were saved.
  onSave: (form: PotForm) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  const found = potProblems(form);
  const problems = tried ? found : {};
  const set = (changes: Partial<PotForm>): void => setForm({ ...form, ...changes });

  const submit = async (): Promise<void> => {
    setTried(true);
    if (Object.keys(found).length > 0) return;
    if (await onSave(form)) onClose();
  };

  return (
    <Sheet
      title={pot === null ? potsCopy.addPotTitle : potsCopy.editPotTitle(pot.name)}
      closable={false}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <Field
        id={`${id}-name`}
        label={potsCopy.name}
        value={form.name}
        // Twice the limit, so a longer name pasted in is told it is too long, at the field.
        maxLength={120}
        problem={problems.name}
        onChange={(name) => set({ name })}
      />
      <Field
        id={`${id}-month`}
        label={potsCopy.monthly}
        value={form.month}
        amount
        hint={potsCopy.monthlyHint}
        problem={problems.month}
        onChange={(month) => set({ month })}
      />
      <Field
        id={`${id}-upto`}
        label={potsCopy.upToField}
        value={form.upTo}
        amount
        hint={potsCopy.upToHint}
        problem={problems.upTo}
        onChange={(upTo) => set({ upTo })}
      />
      <p className={sheet.hint}>{potsCopy.planFrom(formatMonthName(calendarMonth(today)))}</p>
      <SaveKeys
        label={pot === null ? potsCopy.addDone : potsCopy.save}
        busy={busy}
        again={again}
        notice={notice}
        onSave={() => void submit()}
        onCancel={onClose}
      />
    </Sheet>
  );
}
