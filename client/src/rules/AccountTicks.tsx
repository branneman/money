// The counterparty account of a rule, in the edit: a tick for every household account the
// browser knows, grouped under their owners as a rule's words name them, then a field for
// anyone else's account numbers. A household account typed in that field is ticked once the
// field is left, so what shows is what a save writes. The lens's own accounts are greyed and
// out of reach, with a line saying why, since money between them is built in; one a stored
// rule names stays ticked until it is unticked.
import { plainIban } from "@money/shared";
import type { OwnNumbers } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { FieldProblem } from "./FieldProblem.tsx";
import { tickDisabled } from "./form.ts";
import type { OwnerGroup } from "./form.ts";
import styles from "./Rules.module.css";

export function AccountTicks({
  id,
  labelId,
  groups,
  own,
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
  // The numbers of the lens's own accounts.
  own: OwnNumbers;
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
        const builtInId = `${ownersId}-built-in`;
        const holdsOwn = group.accounts.some((account) => own.has(account.number));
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
              {group.accounts.map((account, at) => {
                const disabled = tickDisabled(account.number, ticks, own);
                return (
                  <label
                    key={account.number}
                    className={disabled ? `${sheet.tick} ${styles.closedTick}` : sheet.tick}
                  >
                    <input
                      id={index === 0 && at === 0 ? id : undefined}
                      type="checkbox"
                      checked={ticked.has(account.number)}
                      disabled={disabled}
                      aria-describedby={own.has(account.number) ? builtInId : undefined}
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
                );
              })}
            </span>
            {holdsOwn ? (
              <p id={builtInId} className={`${sheet.hint} ${styles.ownersHint}`}>
                {rulesCopy.ownTicks}
              </p>
            ) : null}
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
