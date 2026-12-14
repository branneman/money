// The counterparty account of a rule, in the edit: a tick for every household account the
// browser knows, grouped under their owners as a rule's words name them, then a field for
// anyone else's account numbers. A household account typed in that field is ticked once the
// field is left, so what shows is what a save writes.
import { plainIban } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { FieldProblem } from "./FieldProblem.tsx";
import type { OwnerGroup } from "./form.ts";
import styles from "./Rules.module.css";

export function AccountTicks({
  id,
  labelId,
  groups,
  ticks,
  others,
  held,
  problem,
  onTicks,
  onOthers,
  onOthersLeft,
}: {
  // The first tick's id, or the others field's when there are no ticks.
  id: string;
  // The row's label, which names the group.
  labelId: string;
  groups: readonly OwnerGroup[];
  // The compact numbers ticked.
  ticks: readonly string[];
  others: string;
  // The stored others hold a comma, so they are kept as they are until the field is changed.
  held: boolean;
  problem: string | undefined;
  onTicks: (ticks: string[]) => void;
  onOthers: (others: string) => void;
  onOthersLeft: () => void;
}) {
  const ticked = new Set(ticks.map(plainIban));
  const othersId = groups.length === 0 ? id : `${id}-others`;
  const described = `${othersId}-hint${problem === undefined ? "" : ` ${othersId}-problem`}`;
  return (
    <div role="group" aria-labelledby={labelId} className={styles.accountTicks}>
      {groups.map((group, index) => {
        const ownersId = `${id}-owners-${index}`;
        return (
          <div
            key={group.owners.join(" ")}
            role="group"
            aria-labelledby={ownersId}
            className={styles.owners}
          >
            <span id={ownersId} className={styles.ownersName}>
              {rulesCopy.owners(group.owners)}
            </span>
            <span className={styles.ownerTicks}>
              {group.accounts.map((account, at) => (
                <label key={account.number} className={sheet.tick}>
                  <input
                    id={index === 0 && at === 0 ? id : undefined}
                    type="checkbox"
                    checked={ticked.has(account.number)}
                    onChange={(event) =>
                      onTicks(
                        event.target.checked
                          ? [...ticks, account.number]
                          : ticks.filter((tick) => plainIban(tick) !== account.number),
                      )
                    }
                  />
                  {account.key}
                </label>
              ))}
            </span>
          </div>
        );
      })}
      <div className={`${sheet.label} ${styles.others}`}>
        <label htmlFor={othersId}>{rulesCopy.otherAccounts}</label>
        <input
          id={othersId}
          type="text"
          className={controls.field}
          value={others}
          spellCheck={false}
          autoCapitalize="none"
          aria-invalid={problem !== undefined}
          aria-describedby={described}
          onChange={(event) => onOthers(event.target.value)}
          onBlur={onOthersLeft}
        />
        <p id={`${othersId}-hint`} className={sheet.hint}>
          {held
            ? `${rulesCopy.otherAccountsHint} ${rulesCopy.heldAccounts}`
            : rulesCopy.otherAccountsHint}
        </p>
        <FieldProblem id={`${othersId}-problem`} text={problem} />
      </div>
    </div>
  );
}
