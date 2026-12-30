// Change the order, in a sheet: the plan, each open pot with what it takes each month and the
// most it fills to, moved up and down by keys, saved as the plan from this month. A pot with
// no monthly amount is not in the plan. Focus stays on the key that moved a pot, in its new
// place, or on the other key when that one is at the end now. Escape and Back close it unsaved.
import { useEffect, useId, useRef, useState } from "react";

import { potsCopy } from "../copy.ts";
import { formatMonthName } from "../format.ts";
import { calendarMonth } from "../totals/months.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { mergedRows, moved, planRowProblems } from "./editing.ts";
import type { PlanRow } from "./editing.ts";
import { Field, SaveKeys } from "./Field.tsx";
import type { PotNames } from "./words.ts";
import styles from "./Pots.module.css";

type Focus = { pot: string; key: "up" | "down" };

export function PlanOrder({
  initial,
  names,
  today,
  busy,
  again,
  notice,
  onSave,
  onClose,
  returnFocus,
}: {
  // The rows of the document as it is now: a pot closed or added meanwhile, by the other
  // person, leaves the rows or joins them at the end.
  initial: readonly PlanRow[];
  names: PotNames;
  today: string;
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  onSave: (rows: readonly PlanRow[]) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [typed, setRows] = useState<readonly PlanRow[]>(initial);
  const rows = mergedRows(typed, initial);
  const [tried, setTried] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  const keys = useRef(new Map<string, HTMLButtonElement>());
  const found = rows.map(planRowProblems);
  const wrong = found.some((problems) => Object.keys(problems).length > 0);

  useEffect(() => {
    if (focus === null) return;
    const index = rows.findIndex((row) => row.pot === focus.pot);
    const atEnd = focus.key === "up" ? index === 0 : index === rows.length - 1;
    const other = focus.key === "up" ? "down" : "up";
    keys.current.get(`${focus.pot}-${atEnd ? other : focus.key}`)?.focus();
    setFocus(null);
  }, [focus, rows]);

  const nameOf = (pot: string): string => {
    const name = names.get(pot);
    if (name === undefined) throw new Error("a pot in the plan is not among the pots");
    return name;
  };
  const set = (index: number, changes: Partial<PlanRow>): void =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  const move = (index: number, by: -1 | 1): void => {
    setRows(moved(rows, index, by));
    setFocus({ pot: rows[index].pot, key: by === -1 ? "up" : "down" });
  };
  const submit = async (): Promise<void> => {
    setTried(true);
    if (wrong) return;
    if (await onSave(rows)) onClose();
  };
  const keyRef =
    (name: string) =>
    (element: HTMLButtonElement | null): void => {
      if (element === null) keys.current.delete(name);
      else keys.current.set(name, element);
    };

  return (
    <Sheet title={potsCopy.orderTitle} closable={false} onClose={onClose} returnFocus={returnFocus}>
      <p className={sheet.line}>{potsCopy.orderHelp}</p>
      <ol className={styles.planRows}>
        {rows.map((row, index) => {
          const name = nameOf(row.pot);
          const problems = tried ? found[index] : {};
          return (
            <li key={row.pot}>
              <fieldset className={styles.planRow}>
                <legend className={styles.planName}>{name}</legend>
                <div className={sheet.actions}>
                  <button
                    ref={keyRef(`${row.pot}-up`)}
                    type="button"
                    className={controls.button}
                    aria-label={potsCopy.moveUp(name)}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    {potsCopy.up}
                  </button>
                  <button
                    ref={keyRef(`${row.pot}-down`)}
                    type="button"
                    className={controls.button}
                    aria-label={potsCopy.moveDown(name)}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    {potsCopy.down}
                  </button>
                </div>
                <div className={styles.planFields}>
                  <Field
                    id={`${id}-${row.pot}-month`}
                    label={potsCopy.monthly}
                    value={row.month}
                    amount
                    problem={problems.month}
                    onChange={(month) => set(index, { month })}
                  />
                  <Field
                    id={`${id}-${row.pot}-upto`}
                    label={potsCopy.upToField}
                    value={row.upTo}
                    amount
                    problem={problems.upTo}
                    onChange={(upTo) => set(index, { upTo })}
                  />
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      <p className={sheet.hint}>{potsCopy.monthlyHint}</p>
      <p className={sheet.hint}>{potsCopy.planFrom(formatMonthName(calendarMonth(today)))}</p>
      <SaveKeys
        label={potsCopy.save}
        busy={busy}
        again={again}
        notice={notice}
        onSave={() => void submit()}
        onCancel={onClose}
      />
    </Sheet>
  );
}
