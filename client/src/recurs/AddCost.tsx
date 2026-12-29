// Add a cost by hand, in a sheet: a category not yet answered, or a cost of its own with a name,
// an amount, a rhythm and the month it is next due. Escape and Back close it without saving.
import { RHYTHMS } from "@money/shared";
import type { Category, RecurringCost } from "@money/shared";
import { useId, useState } from "react";

import { recursCopy } from "../copy.ts";
import { CategoryOptions } from "../categories/CategoryOptions.tsx";
import { FieldProblem } from "../rules/FieldProblem.tsx";
import controls from "../ui/controls.module.css";
import { SaveStatus } from "../app/SaveStatus.tsx";
import type { Notice } from "../transactions/use-change-save.ts";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { handCost, nameProblem, ownProblems } from "./editing.ts";
import type { OwnForm } from "./editing.ts";
import styles from "./WhatRecurs.module.css";

type Kind = "category" | "own";

export function AddCost({
  categories,
  busy,
  again,
  notice,
  newId,
  onAdd,
  onClose,
  returnFocus,
}: {
  // The categories not yet answered.
  categories: readonly Category[];
  busy: boolean;
  again: boolean;
  notice: Notice | null;
  newId: () => string;
  // Saves the cost; true when it was saved.
  onAdd: (cost: RecurringCost) => Promise<boolean>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<Kind>(categories.length === 0 ? "own" : "category");
  const [category, setCategory] = useState("");
  const [name, setName] = useState("");
  const [own, setOwn] = useState<OwnForm>({ amount: "", rhythm: "yearly", from: "" });
  const [tried, setTried] = useState(false);

  const chosen = categories.find((c) => c.id === category) ?? null;
  const problems: Partial<Record<"category" | "name" | "amount" | "from", string>> = {};
  if (kind === "category") {
    if (chosen === null) problems.category = recursCopy.addCategoryNeeded;
  } else {
    const nameIs = nameProblem(name);
    if (nameIs !== null) problems.name = nameIs;
    Object.assign(problems, ownProblems(own));
  }
  const found = Object.keys(problems).length > 0;
  const shown = tried ? problems : {};
  const setField = (changes: Partial<OwnForm>): void => setOwn({ ...own, ...changes });

  const submit = async (): Promise<void> => {
    setTried(true);
    if (found) return;
    const cost: RecurringCost =
      kind === "category"
        ? {
            id: newId(),
            name: chosen?.name ?? "",
            of: { category },
            basis: "average",
            save: true,
          }
        : handCost({ name, ...own }, newId);
    if (await onAdd(cost)) onClose();
  };

  return (
    <Sheet title={recursCopy.addTitle} onClose={onClose} returnFocus={returnFocus}>
      <div className={styles.ownFields}>
        <fieldset className={styles.basis}>
          <legend className={styles.subheading}>{recursCopy.addKindLegend}</legend>
          {(["category", "own"] as const).map((option) => (
            <label key={option} className={styles.choice}>
              <input
                type="radio"
                name={`${id}-kind`}
                checked={kind === option}
                disabled={option === "category" && categories.length === 0}
                onChange={() => {
                  setKind(option);
                  setTried(false);
                }}
              />
              {option === "category" ? recursCopy.addKindCategory : recursCopy.addKindOwn}
            </label>
          ))}
        </fieldset>
        {categories.length === 0 ? (
          <p className={sheet.hint}>{recursCopy.addNoCategories}</p>
        ) : null}
        {kind === "category" ? (
          <div className={sheet.label}>
            <label htmlFor={`${id}-category`}>{recursCopy.addCategory}</label>
            <select
              id={`${id}-category`}
              className={controls.select}
              value={category}
              aria-invalid={shown.category !== undefined}
              aria-describedby={shown.category === undefined ? undefined : `${id}-category-problem`}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">{recursCopy.addChooseCategory}</option>
              <CategoryOptions categories={categories} />
            </select>
            <FieldProblem id={`${id}-category-problem`} text={shown.category} />
            <p className={sheet.hint}>{recursCopy.addCategoryHint}</p>
          </div>
        ) : (
          <>
            <div className={sheet.label}>
              <label htmlFor={`${id}-name`}>{recursCopy.name}</label>
              <input
                id={`${id}-name`}
                type="text"
                className={controls.field}
                value={name}
                maxLength={200}
                aria-invalid={shown.name !== undefined}
                aria-describedby={shown.name === undefined ? undefined : `${id}-name-problem`}
                onChange={(event) => setName(event.target.value)}
              />
              <FieldProblem id={`${id}-name-problem`} text={shown.name} />
            </div>
            <div className={sheet.label}>
              <label htmlFor={`${id}-amount`}>{recursCopy.amount}</label>
              <input
                id={`${id}-amount`}
                type="text"
                inputMode="decimal"
                className={controls.field}
                value={own.amount}
                placeholder={recursCopy.amountHint}
                aria-invalid={shown.amount !== undefined}
                aria-describedby={shown.amount === undefined ? undefined : `${id}-amount-problem`}
                onChange={(event) => setField({ amount: event.target.value })}
              />
              <FieldProblem id={`${id}-amount-problem`} text={shown.amount} />
            </div>
            <div className={sheet.label}>
              <label htmlFor={`${id}-rhythm`}>{recursCopy.paidLabel}</label>
              <select
                id={`${id}-rhythm`}
                className={controls.select}
                value={own.rhythm}
                onChange={(event) => {
                  const rhythm = RHYTHMS.find((r) => r === event.target.value);
                  if (rhythm === undefined) throw new Error("the select offered an unknown rhythm");
                  setField({ rhythm });
                }}
              >
                {RHYTHMS.map((rhythm) => (
                  <option key={rhythm} value={rhythm}>
                    {recursCopy.rhythmLead[rhythm]}
                  </option>
                ))}
              </select>
            </div>
            <div className={sheet.label}>
              <label htmlFor={`${id}-from`}>{recursCopy.from}</label>
              <input
                id={`${id}-from`}
                type="text"
                className={controls.field}
                value={own.from}
                placeholder={recursCopy.fromHint}
                aria-invalid={shown.from !== undefined}
                aria-describedby={shown.from === undefined ? undefined : `${id}-from-problem`}
                onChange={(event) => setField({ from: event.target.value })}
              />
              <FieldProblem id={`${id}-from-problem`} text={shown.from} />
            </div>
          </>
        )}
        {again ? <p className={sheet.hint}>{recursCopy.theirsEdit}</p> : null}
        <div className={styles.actions}>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={busy}
            onClick={() => void submit()}
          >
            {again ? recursCopy.applyAgain : recursCopy.addDone}
          </button>
          <button type="button" className={controls.button} onClick={onClose}>
            {recursCopy.cancel}
          </button>
        </div>
        <SaveStatus
          message={notice?.text ?? null}
          problem={notice?.problem === true}
          reloadLabel={notice?.reloadLabel ?? null}
        />
      </div>
    </Sheet>
  );
}
