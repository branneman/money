// Start pots, in a sheet: the start is today; Irregular costs takes what What recurs sets aside
// each month, or €0 while nothing is ticked there; the household says how much of today's
// balance it starts with, and the rest is Not in a pot. Escape and Back close it unsaved.
import { useId, useState } from "react";

import { potsCopy } from "../copy.ts";
import { formatDayLong } from "../format.ts";
import { euros } from "../recurs/words.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { startCents, startProblems } from "./editing.ts";
import { Field, SaveKeys } from "./Field.tsx";
import { preciseEuros } from "./words.ts";

export function StartPots({
  balance,
  monthly,
  ticked,
  today,
  busy,
  again,
  notice,
  onStart,
  onClose,
  returnFocus,
}: {
  // What the savings hold today.
  balance: number;
  // What What recurs sets aside a month, and whether anything is ticked there.
  monthly: number;
  ticked: boolean;
  today: string;
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  // Starts pots with what Irregular costs holds; true when it was saved.
  onStart: (holds: number) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  // Nothing held to begin with, as a field shows an amount, so Start pots at once starts so.
  const [holds, setHolds] = useState("0.00");
  const [tried, setTried] = useState(false);
  const problem = startProblems(holds, balance);
  const rest = problem === null ? balance - startCents(holds) : null;

  const submit = async (): Promise<void> => {
    setTried(true);
    if (problem !== null) return;
    if (await onStart(startCents(holds))) onClose();
  };

  return (
    <Sheet title={potsCopy.startTitle} closable={false} onClose={onClose} returnFocus={returnFocus}>
      <p className={sheet.line}>
        {potsCopy.startToday(formatDayLong(today, Number(today.slice(0, 4))))}
      </p>
      <p className={sheet.line}>
        {ticked ? potsCopy.startIrregular(euros(Math.round(monthly))) : potsCopy.startNothingTicked}
      </p>
      <Field
        id={`${id}-holds`}
        label={potsCopy.startHolds}
        value={holds}
        amount
        hint={potsCopy.startHoldsHint(euros(balance))}
        problem={tried ? (problem ?? undefined) : undefined}
        onChange={setHolds}
      />
      <p className={sheet.line} aria-live="polite">
        {rest === null ? null : potsCopy.startRest(preciseEuros(rest))}
      </p>
      <SaveKeys
        label={potsCopy.startKey}
        busy={busy}
        again={again}
        notice={notice}
        onSave={() => void submit()}
        onCancel={onClose}
      />
    </Sheet>
  );
}
