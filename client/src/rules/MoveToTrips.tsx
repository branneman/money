// The sheet that moves the set's date ranges to trips: the rules by name and dates, those that
// stay and why, what a trip cannot keep, what changes category, and "Move to Trips", which
// saves the trips first and then the rules without them. When the second save fails the line on
// Rules stays, and pressing it again only removes the rules, since their trips are there.
import { applyTripChange, EMPTY_OVERRIDES } from "@money/shared";
import type { Match, OwnerSet, Rule } from "@money/shared";
import { useMemo, useState } from "react";

import type { Api } from "../api.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { rulesCopy, tableCopy, tripsCopy } from "../copy.ts";
import type { Store } from "../data/store.ts";
import type { Household } from "../household.ts";
import { problemWords } from "../trips/save.ts";
import { useTripSave } from "../trips/TripEditor.tsx";
import { refused, told } from "../transactions/use-change-save.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import { movedCount } from "./change.ts";
import type { Lens } from "./change.ts";
import { datesOf } from "./conditions.ts";
import { moveMoves, planMove } from "./move-trips.ts";
import { Preview } from "./Preview.tsx";
import { titlesIn } from "./reading.ts";
import { useRuleSave } from "./use-rule-save.ts";
import styles from "./Rules.module.css";

export function MoveToTrips({
  store,
  lens,
  api,
  csrf,
  onStore,
  household,
  nameOf,
  wordsOf,
  onClose,
  onDone,
  returnFocus,
}: {
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
  household: Household;
  nameOf: (category: string | null) => string;
  // A rule's conditions in words, from a match.
  wordsOf: (match: Match) => string;
  // Cancel, Escape or Back: nothing is saved.
  onClose: () => void;
  // Moved: the words for the screen.
  // `left`: how many date ranges stay, refused.
  onDone: (text: string, left: number) => void;
  returnFocus: () => void;
}) {
  const ruleSave = useRuleSave({ store, lens, api, csrf, onStore });
  const tripSave = useTripSave({ store, lens, api, csrf, onStore });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [again, setAgain] = useState(false);
  const categories = store.data.categories.categories;
  const { rules, rows, own } = ruleSave;
  const trips = tripSave.doc.trips;
  const saving = ruleSave.saving || tripSave.saving;

  const plan = useMemo(() => planMove(rules, trips, categories), [rules, trips, categories]);
  const titleOfId = useMemo(() => titlesIn(rules, categories), [rules, categories]);
  const ruleOfId = (id: string): Rule => {
    const found = rules.find((rule) => rule.id === id);
    if (found === undefined) throw new Error("the move named a rule the lens does not have");
    return found;
  };
  const moves = useMemo(() => {
    const transactions = rows.map((row) => row.transaction);
    const current: Lens = {
      transactions,
      rules,
      overrides: (store.data.overrides[lens.key] ?? EMPTY_OVERRIDES).overrides,
      categories,
      household,
      own,
      trips,
      before: store.categorised,
    };
    return moveMoves(current, plan).moves;
  }, [rows, rules, store, lens.key, categories, household, own, trips, plan]);

  const putIds = new Set(plan.change.put.map((trip) => `r-${trip.id.slice(2)}`));
  const becoming = plan.removeRules.filter((id) => putIds.has(id));
  const onlyRemoved = plan.removeRules.filter((id) => !putIds.has(id));
  const kept = new Map(plan.notKept.map((entry) => [entry.ruleId, entry.conditions]));
  const everything = new Set(plan.takesEverything);
  const overlapsWith = new Map(plan.overlapsWith.map((o) => [o.ruleId, o.names] as const));
  const nothing = plan.removeRules.length === 0;

  const dated = (rule: Rule): string => {
    const dates = datesOf(rule.match);
    return dates === null ? titleOfId(rule.id) : `${titleOfId(rule.id)}, ${dates}`;
  };
  const lost = (rule: Rule): string => {
    const keys = kept.get(rule.id) ?? [];
    const entries = Object.entries(rule.match).filter(([key]) => keys.includes(key));
    return wordsOf(Object.fromEntries(entries));
  };

  const submit = async (): Promise<void> => {
    setNotice(null);
    if (plan.change.put.length > 0) {
      const base = tripSave.doc;
      const saved = await tripSave.save({ ...plan.change, version: base.version });
      if (saved.kind !== "saved") {
        setAgain(true);
        switch (saved.kind) {
          case "theirs":
            setNotice(told(tripsCopy.theirsShown));
            return;
          case "invalid": {
            const after = applyTripChange(saved.document?.trips ?? base.trips, {
              ...plan.change,
              version: 0,
            });
            setNotice(refused([...new Set(problemWords(saved.problems, after))].join(" ")));
            return;
          }
          case "stale":
          case "failed":
            setNotice(saved.notice);
            return;
        }
      }
    }
    const outcome = await ruleSave.save({ kind: "remove-many", ids: plan.removeRules });
    switch (outcome.kind) {
      case "saved":
        onDone(rulesCopy.moveDone(plan.change.put.length, outcome.moved), plan.refused.length);
        return;
      case "stale":
      case "failed":
        setAgain(true);
        setNotice(outcome.notice);
        return;
      case "gone":
      case "same":
        setAgain(true);
        setNotice(refused(rulesCopy.moveRulesLeft));
        return;
    }
  };

  return (
    <Sheet
      title={rulesCopy.moveTitle}
      shows="move to trips"
      closable={false}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={
        <>
          <button type="button" className={controls.button} onClick={onClose}>
            {rulesCopy.cancel}
          </button>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving || nothing}
            onClick={() => void submit()}
          >
            {again ? rulesCopy.moveAgain : rulesCopy.moveSave}
          </button>
        </>
      }
    >
      <div className={styles.edit}>
        <p className={sheet.line}>{rulesCopy.moveHelp}</p>
        {nothing ? <p className={sheet.line}>{rulesCopy.moveNothing}</p> : null}
        {becoming.length === 0 ? null : (
          <div className={styles.moved}>
            <p className={sheet.line}>{rulesCopy.moveWillBecome}</p>
            <ul className={styles.movedRules}>
              {becoming.map((id) => {
                const rule = ruleOfId(id);
                return (
                  <li key={id} className={styles.movedRule}>
                    {dated(rule)}
                    {everything.has(id) ? `, ${rulesCopy.moveTakesEverything}` : ""}
                    {kept.has(id) ? (
                      <span className={styles.hint}> {rulesCopy.moveNotKept(lost(rule))}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {onlyRemoved.length === 0 ? null : (
          <div className={styles.moved}>
            <p className={sheet.line}>{rulesCopy.moveOnlyRules}</p>
            <ul className={styles.movedRules}>
              {onlyRemoved.map((id) => (
                <li key={id} className={styles.movedRule}>
                  {dated(ruleOfId(id))}
                </li>
              ))}
            </ul>
          </div>
        )}
        {plan.refused.length === 0 ? null : (
          <div className={styles.moved}>
            <p className={sheet.line}>{rulesCopy.moveRefused}</p>
            <ul className={styles.movedRules}>
              {plan.refused.map(({ ruleId, reason }) => (
                <li key={ruleId} className={styles.movedRule}>
                  {dated(ruleOfId(ruleId))}
                  <span className={styles.hint}>
                    {" "}
                    {reason === "overlaps"
                      ? rulesCopy.moveRefusal.overlaps((overlapsWith.get(ruleId) ?? []).join(", "))
                      : rulesCopy.moveRefusal[reason]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Preview
          moves={moves}
          summary={
            movedCount(moves) === 0 ? rulesCopy.previewNone : rulesCopy.summary(movedCount(moves))
          }
          nameOf={nameOf}
          household={household}
        />
        <SaveStatus
          message={saving ? tableCopy.saving : (notice?.text ?? null)}
          problem={!saving && notice?.problem === true}
          reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
        />
      </div>
    </Sheet>
  );
}
