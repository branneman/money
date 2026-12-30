// Which pot it came from, in a sheet, from Choose a pot or from a draw: the movement out of
// savings (its accounts and day, its description where the person reads the row, its amount);
// the suggestion with its reason and From Irregular costs; or Choose the pot, each pot with
// what it holds and Not in a pot; or Split it over pots, with what is placed so far, saved only
// when it adds up. An answer opens the same sheet, to change it or to remove it, when it waits
// on a pot again. Escape and Back close it unsaved.
import type { Draw, SavingsMovement } from "@money/shared";
import { useId, useState } from "react";

import { SaveStatus } from "../app/SaveStatus.tsx";
import { potsCopy } from "../copy.ts";
import { formatAmount } from "../format.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { NOT_IN_A_POT, splitDraw, splitFormOf, splitPlaced, wholeDraw } from "./editing.ts";
import type { SplitForm } from "./editing.ts";
import { Field, SaveKeys } from "./Field.tsx";
import type { Suggestion } from "./suggest.ts";
import { answeredLine, movementLine, suggestionLine } from "./words.ts";
import type { PotNames } from "./words.ts";
import styles from "./Pots.module.css";

// A pot the movement can come from, or Not in a pot (NOT_IN_A_POT), with what it holds.
export type DrawChoice = { id: string; name: string; holds: string };

type Way = "choose" | "split" | null;

const cents = (amount: number): string => formatAmount(amount, "EUR");

export function WhichPot({
  movement,
  savings,
  description,
  suggestion,
  choices,
  draw,
  names,
  today,
  busy,
  again,
  notice,
  onSave,
  onRemove,
  onClose,
  returnFocus,
}: {
  movement: SavingsMovement;
  // The savings account it went out of.
  savings: string;
  // The row's description, where the person reads the row.
  description: string | null;
  suggestion: Suggestion | null;
  choices: readonly DrawChoice[];
  // The answer it has, or null while it waits.
  draw: Draw | null;
  names: PotNames;
  today: string;
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  onSave: (draw: Draw) => Promise<boolean>;
  onRemove: (draw: Draw) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const size = -movement.amount;
  const [way, setWay] = useState<Way>(
    draw === null ? null : draw.from.length === 1 ? "choose" : "split",
  );
  const [chosen, setChosen] = useState<string>(
    draw?.from.length === 1 ? (draw.from[0].pot ?? NOT_IN_A_POT) : (suggestion?.pot ?? ""),
  );
  const [split, setSplit] = useState<SplitForm>(() =>
    splitFormOf(
      choices.map((choice) => choice.id),
      draw,
    ),
  );
  // The way the last save was made, so that after the other person's save came first, the key
  // that made it is the one that says Apply again.
  const [tried, setTried] = useState<"suggested" | "choose" | "split" | null>(null);
  const againBy = (by: "suggested" | "choose" | "split"): boolean => again && tried === by;
  const placed = splitPlaced(split);
  const splitMade = splitDraw(movement, split);

  const save = async (made: Draw, by: "suggested" | "choose" | "split"): Promise<void> => {
    setTried(by);
    if (await onSave(made)) onClose();
  };
  const suggested =
    suggestion === null ? null : (choices.find((choice) => choice.id === suggestion.pot) ?? null);

  return (
    <Sheet title={potsCopy.whichTitle} closable={false} onClose={onClose} returnFocus={returnFocus}>
      <div className={sheet.section}>
        <p className={sheet.line}>{movementLine(movement, savings, today)}</p>
        {description === null ? null : <p className={sheet.hint}>{description}</p>}
        <p className={sheet.line}>{cents(size)}</p>
        {draw === null ? null : <p className={sheet.line}>{answeredLine(draw, names)}</p>}
      </div>
      {suggestion === null || suggested === null ? null : (
        <div className={sheet.section}>
          <p className={sheet.line}>{suggestionLine(suggestion, today)}</p>
          <div className={sheet.actions}>
            <button
              type="button"
              className={`${controls.button} ${controls.primary}`}
              disabled={busy}
              onClick={() => void save(wholeDraw(movement, suggestion.pot), "suggested")}
            >
              {againBy("suggested") ? potsCopy.applyAgain : potsCopy.fromPot(suggested.name)}
            </button>
          </div>
          {againBy("suggested") ? <p className={sheet.hint}>{potsCopy.theirsEdit}</p> : null}
        </div>
      )}
      <div className={sheet.actions}>
        <button
          type="button"
          className={controls.button}
          aria-pressed={way === "choose"}
          onClick={() => setWay(way === "choose" ? null : "choose")}
        >
          {potsCopy.chooseThePot}
        </button>
        <button
          type="button"
          className={controls.button}
          aria-pressed={way === "split"}
          onClick={() => setWay(way === "split" ? null : "split")}
        >
          {potsCopy.splitKey}
        </button>
      </div>
      {way === "choose" ? (
        <fieldset className={styles.choices}>
          <legend className={sheet.legend}>{potsCopy.chooseThePot}</legend>
          {choices.map((choice) => (
            <label key={choice.id} className={styles.choice}>
              <input
                type="radio"
                name={`${id}-pot`}
                checked={chosen === choice.id}
                onChange={() => setChosen(choice.id)}
              />
              {potsCopy.potHolds(choice.name, choice.holds)}
            </label>
          ))}
        </fieldset>
      ) : null}
      {way === "split" ? (
        <fieldset className={styles.choices}>
          <legend className={sheet.legend}>{potsCopy.splitKey}</legend>
          {choices.map((choice) => (
            <Field
              key={choice.id}
              id={`${id}-${choice.id}`}
              label={potsCopy.shareOf(choice.name)}
              value={split[choice.id] ?? ""}
              amount
              hint={potsCopy.holds(choice.holds)}
              problem={undefined}
              onChange={(text) => setSplit({ ...split, [choice.id]: text })}
            />
          ))}
          <p className={sheet.line} aria-live="polite">
            {placed === null ? potsCopy.amountNeeded : potsCopy.placed(cents(placed), cents(size))}
          </p>
        </fieldset>
      ) : null}
      {way === null ? (
        <SaveStatusOnly notice={notice} onCancel={onClose} />
      ) : (
        <SaveKeys
          label={potsCopy.save}
          busy={busy}
          again={way !== null && againBy(way)}
          ready={way === "choose" ? chosen !== "" : splitMade !== null}
          notice={notice}
          onSave={() => {
            if (way === "split") {
              if (splitMade !== null) void save(splitMade, "split");
            } else if (chosen !== "") {
              void save(wholeDraw(movement, chosen === NOT_IN_A_POT ? null : chosen), "choose");
            }
          }}
          onCancel={onClose}
        />
      )}
      {draw === null ? null : (
        <div className={sheet.actions}>
          <button
            type="button"
            className={controls.button}
            disabled={busy}
            onClick={() =>
              void onRemove(draw).then((removed) => {
                if (removed) onClose();
              })
            }
          >
            {potsCopy.removeAnswer}
          </button>
        </div>
      )}
    </Sheet>
  );
}

// With no way chosen yet: Cancel, and how the last save went.
function SaveStatusOnly({ notice, onCancel }: { notice: Notice | null; onCancel: () => void }) {
  return (
    <>
      <div className={sheet.actions}>
        <button type="button" className={controls.button} onClick={onCancel}>
          {potsCopy.cancel}
        </button>
      </div>
      <SaveStatus
        message={notice?.text ?? null}
        problem={notice?.problem === true}
        reloadLabel={notice?.reloadLabel ?? null}
      />
    </>
  );
}
