// The sheets over the Pots screen, each saving through usePots.ts as one change (editing.ts):
// Start pots, Add a pot, Edit, Change the order, Move between pots, Which pot it came from and
// Check against the bank. The sheet open is named by `Open`; potsSheet gives null when what it
// is about is gone (the start the other person made, a pot closed or a transfer no longer in
// the history), and the screen then closes it.
import { identityOf, transactionKey } from "@money/shared";
import type { PotsChange, PotsDocument, Transaction, TransactionRef } from "@money/shared";
import type { ReactElement } from "react";

import { potsCopy } from "../copy.ts";
import { formatMonthName } from "../format.ts";
import type { RecurList } from "../recurs/list.ts";
import { euros } from "../recurs/words.ts";
import { calendarMonth } from "../totals/months.ts";
import { CheckSheet } from "./CheckSheet.tsx";
import {
  checkChange,
  checkFound,
  checkOf,
  checkRemoved,
  drawChange,
  drawRemoved,
  moveChange,
  moveOf,
  NOT_IN_A_POT,
  orderChange,
  planRowsOf,
  potAdded,
  potEdited,
  potFormOf,
  startChange,
} from "./editing.ts";
import type { PotsInput, PotsState } from "./holds.ts";
import { MoveSheet } from "./MoveSheet.tsx";
import { PlanOrder } from "./PlanOrder.tsx";
import { PotEditor } from "./PotEditor.tsx";
import { StartPots } from "./StartPots.tsx";
import { suggestion } from "./suggest.ts";
import type { PaidInput } from "./suggest.ts";
import { makeId } from "./usePots.ts";
import type { Done, usePots } from "./usePots.ts";
import { WhichPot } from "./WhichPot.tsx";
import { differenceLine, openOn } from "./words.ts";

// The sheet open over the screen. A movement out is named by its identity.
export type Open =
  | { kind: "start" }
  | { kind: "add" }
  | { kind: "edit"; pot: string }
  | { kind: "order" }
  | { kind: "move" }
  | { kind: "which"; movement: string }
  | { kind: "check" };

export type SheetContext = {
  open: Open;
  input: PotsInput;
  state: PotsState;
  list: RecurList;
  // What What recurs' costs paid, for the suggestion.
  paid: Omit<PaidInput, "state" | "doc">;
  // The rows the person reads, by identity.
  readable: ReadonlyMap<string, Transaction>;
  today: string;
  pots: ReturnType<typeof usePots>;
  onClose: () => void;
  returnFocus: () => void;
};

// The savings account of the lens a movement belongs to.
const savingsOf = (input: PotsInput, ref: TransactionRef): string => {
  const key = transactionKey(ref);
  const found = input.savings.all.find((account) =>
    (input.movements[account] ?? []).some((m) => transactionKey(m.ref) === key),
  );
  if (found === undefined) throw new Error("a movement out is not of the lens's savings");
  return found;
};

export const potsSheet = (context: SheetContext): ReactElement | null => {
  const { open, input, state, list, today, pots } = context;
  const doc: PotsDocument = input.doc;
  const againFor = (key: string): boolean => pots.again === key;
  const saved = async (
    make: (stored: PotsDocument) => PotsChange | null,
    done: Done,
    key: string,
  ): Promise<boolean> => (await pots.run(make, { done, key })) === "saved";
  const common = {
    busy: pots.saving,
    notice: pots.notice,
    onClose: context.onClose,
    returnFocus: context.returnFocus,
  };
  const thisMonth = formatMonthName(calendarMonth(today));
  const start = doc.start;

  if (open.kind === "start") {
    if (start !== null) return null;
    return (
      <StartPots
        {...common}
        balance={state.balance}
        monthly={list.savedMonth}
        ticked={list.saved.length > 0}
        today={today}
        again={againFor("start")}
        onStart={(holds) =>
          saved(
            (stored) =>
              startChange({
                doc: stored,
                today,
                id: makeId("pt"),
                monthly: list.savedMonth,
                holds,
              }),
            potsCopy.started,
            "start",
          )
        }
      />
    );
  }
  if (start === null) return null;

  const names = new Map(doc.pots.map((pot) => [pot.id, pot.name]));
  const lines = state.lines.filter((l) => openOn(l.pot, today));
  switch (open.kind) {
    case "add":
      return (
        <PotEditor
          {...common}
          pot={null}
          initial={{ name: "", month: "", upTo: "" }}
          today={today}
          again={againFor("add")}
          onSave={(form) =>
            saved((stored) => potAdded(stored, form, makeId("pt"), today), potsCopy.added, "add")
          }
        />
      );
    case "edit": {
      // Only a pot open today is edited: one the other person closed meanwhile closes the sheet.
      const pot = doc.pots.find((p) => p.id === open.pot && openOn(p, today));
      if (pot === undefined) return null;
      return (
        <PotEditor
          {...common}
          pot={pot}
          initial={potFormOf(pot, doc, today)}
          today={today}
          again={againFor(`edit:${pot.id}`)}
          onSave={(form) =>
            saved((stored) => potEdited(stored, pot, form, today), potsCopy.saved, `edit:${pot.id}`)
          }
        />
      );
    }
    case "order":
      return (
        <PlanOrder
          {...common}
          initial={planRowsOf(doc, today)}
          names={names}
          today={today}
          again={againFor("order")}
          onSave={(rows) =>
            saved(
              (stored) => orderChange(stored, rows, today),
              potsCopy.savedPlan(thisMonth),
              "order",
            )
          }
        />
      );
    case "move":
      return (
        <MoveSheet
          {...common}
          choices={[
            ...lines.map((l) => ({
              id: l.pot.id,
              label: potsCopy.potHolds(l.pot.name, euros(l.holds)),
            })),
            {
              id: NOT_IN_A_POT,
              label: potsCopy.potHolds(potsCopy.notInPot, euros(state.notInPot)),
            },
          ]}
          start={start.date}
          today={today}
          again={againFor("move")}
          onMove={(form) =>
            saved(
              (stored) => moveChange(stored, moveOf(form, makeId("pm"))),
              potsCopy.moved,
              "move",
            )
          }
        />
      );
    case "which": {
      const movement = state.out.find((m) => identityOf(m.ref) === open.movement);
      if (movement === undefined) return null;
      const row = context.readable.get(open.movement);
      const key = `draw:${open.movement}`;
      return (
        <WhichPot
          {...common}
          movement={movement}
          savings={savingsOf(input, movement.ref)}
          description={row === undefined || row.description === "" ? null : row.description}
          suggestion={suggestion({ ...context.paid, state, doc, movement })}
          choices={[
            ...lines
              .filter((l) => openOn(l.pot, movement.date))
              .map((l) => ({ id: l.pot.id, name: l.pot.name, holds: euros(l.holds) })),
            { id: NOT_IN_A_POT, name: potsCopy.notInPot, holds: euros(state.notInPot) },
          ]}
          draw={
            doc.draws.find((d) => transactionKey(d.of) === transactionKey(movement.ref)) ?? null
          }
          names={names}
          today={today}
          again={againFor(key)}
          onSave={(draw) => saved((stored) => drawChange(stored, draw), potsCopy.answered, key)}
          onRemove={(draw) =>
            saved((stored) => drawRemoved(stored, [draw]), potsCopy.answerRemoved, key)
          }
        />
      );
    }
    case "check":
      return (
        <CheckSheet
          {...common}
          accounts={input.savings.open}
          checks={doc.checks.filter((c) => input.savings.all.includes(c.account))}
          start={start.date}
          today={today}
          again={againFor("check")}
          onCheck={(form) => {
            const check = checkOf(form, makeId("pc"));
            return saved(
              (stored) => checkChange(stored, check),
              (after) => differenceLine(checkFound(input.movements, after, check)),
              "check",
            );
          }}
          onRemove={(check) =>
            saved(
              (stored) => checkRemoved(stored, check.id),
              potsCopy.checkRemoved,
              `check:${check.id}`,
            )
          }
        />
      );
  }
};
