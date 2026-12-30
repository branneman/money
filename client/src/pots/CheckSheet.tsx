// Check against the bank, in a sheet: the account, the day (yesterday) and the balance the bank
// shows at the end of it, which may be 0 or less. Saving says the difference from what was
// counted, and the sheet stays open on the checks, newest first, each removable. Escape and
// Back close it.
import type { Check } from "@money/shared";
import { useEffect, useId, useRef, useState } from "react";

import { potsCopy } from "../copy.ts";
import { formatAmount, formatDayLong } from "../format.ts";
import { FieldProblem } from "../rules/FieldProblem.tsx";
import type { Notice } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { checkFormOf, checkProblems } from "./editing.ts";
import type { CheckForm } from "./editing.ts";
import { Field, SaveKeys } from "./Field.tsx";

export function CheckSheet({
  accounts,
  checks,
  start,
  today,
  busy,
  again,
  notice,
  onCheck,
  onRemove,
  onClose,
  returnFocus,
}: {
  // The lens's open savings accounts.
  accounts: readonly string[];
  // The checks stored, of any of the lens's savings accounts.
  checks: readonly Check[];
  start: string;
  today: string;
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  // Saves the check; true when it was saved.
  onCheck: (form: CheckForm) => Promise<boolean>;
  // Removes the check; true when it was saved.
  onRemove: (check: Check) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [form, setForm] = useState<CheckForm>(() => checkFormOf(accounts, start, today));
  const [tried, setTried] = useState(false);
  // Where focus goes when a check's Remove, which had it, is gone: the heading of the checks, or
  // the line at the top when none is left.
  const checksHeading = useRef<HTMLHeadingElement>(null);
  const helpLine = useRef<HTMLParagraphElement>(null);
  const [refocus, setRefocus] = useState(false);
  useEffect(() => {
    if (!refocus) return;
    (checksHeading.current ?? helpLine.current)?.focus();
    setRefocus(false);
  }, [refocus]);
  const found = checkProblems(form, accounts, start, today);
  const problems = tried ? found : {};
  const set = (changes: Partial<CheckForm>): void => setForm({ ...form, ...changes });
  const thisYear = Number(today.slice(0, 4));
  const listed = checks.toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const submit = async (): Promise<void> => {
    setTried(true);
    if (Object.keys(found).length > 0) return;
    if (await onCheck(form)) {
      setTried(false);
      setForm({ ...form, balance: "" });
    }
  };

  return (
    <Sheet title={potsCopy.checkTitle} onClose={onClose} returnFocus={returnFocus}>
      <p ref={helpLine} tabIndex={-1} className={sheet.line}>
        {potsCopy.checkHelp}
      </p>
      <div className={sheet.label}>
        <label htmlFor={`${id}-account`}>{potsCopy.accountField}</label>
        <select
          id={`${id}-account`}
          className={controls.select}
          value={form.account}
          aria-invalid={problems.account !== undefined}
          aria-describedby={problems.account === undefined ? undefined : `${id}-account-problem`}
          onChange={(event) => set({ account: event.target.value })}
        >
          {accounts.map((account) => (
            <option key={account} value={account}>
              {account}
            </option>
          ))}
        </select>
        <FieldProblem id={`${id}-account-problem`} text={problems.account} />
      </div>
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
        id={`${id}-balance`}
        label={potsCopy.balanceField}
        value={form.balance}
        amount
        hint={potsCopy.balanceHint}
        problem={problems.balance}
        onChange={(balance) => set({ balance })}
      />
      <SaveKeys
        label={potsCopy.checkDone}
        busy={busy}
        again={again}
        notice={notice}
        onSave={() => void submit()}
        onCancel={onClose}
      />
      {listed.length === 0 ? null : (
        <section className={sheet.section} aria-labelledby={`${id}-checks`}>
          <h3 id={`${id}-checks`} ref={checksHeading} tabIndex={-1} className={sheet.heading}>
            {potsCopy.checksTitle}
          </h3>
          <ul className={sheet.moves}>
            {listed.map((check) => {
              const day = formatDayLong(check.date, thisYear);
              return (
                <li key={check.id} className={sheet.move}>
                  <span>
                    {potsCopy.checkLine(check.account, day, formatAmount(check.balance, "EUR"))}
                  </span>
                  <button
                    type="button"
                    className={controls.button}
                    disabled={busy}
                    aria-label={potsCopy.removeCheckLabel(check.account, day)}
                    onClick={() =>
                      void onRemove(check).then((removed) => {
                        if (removed) setRefocus(true);
                      })
                    }
                  >
                    {potsCopy.removeCheck}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
