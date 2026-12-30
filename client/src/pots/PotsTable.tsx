// The pots as a table: each pot with its plan, what it fills and what it holds, then Not in a
// pot, and the savings in the foot, the plan's month and the balance. On a phone the Fills
// column drops under the pot's name. Each pot's name opens it.
import { potsCopy } from "../copy.ts";
import type { RecurList } from "../recurs/list.ts";
import { euros } from "../recurs/words.ts";
import type { PotLine, PotsState } from "./holds.ts";
import { fillsCell, planCell, restCell, savingsMonth } from "./words.ts";
import styles from "./Pots.module.css";

export function PotsTable({
  state,
  lines,
  list,
  named,
  compact,
  onOpen,
}: {
  state: PotsState;
  // The pots shown: those not closed.
  lines: readonly PotLine[];
  list: RecurList;
  named: string | null;
  // On a phone: Fills under the name.
  compact: boolean;
  onOpen: (id: string, element: HTMLElement) => void;
}) {
  const rest = restCell(state);
  const span = compact ? 1 : 2;
  return (
    <div className={styles.scroll}>
      <table className={compact ? `${styles.table} ${styles.compact}` : styles.table}>
        <thead>
          <tr>
            <th scope="col">{potsCopy.potHead}</th>
            <th scope="col">{potsCopy.planHead}</th>
            {compact ? null : <th scope="col">{potsCopy.fillsHead}</th>}
            <th scope="col" className={styles.number}>
              {potsCopy.holdsHead}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const current = line.pot.id === named;
            return (
              <tr key={line.pot.id} className={current ? styles.chosen : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    className={styles.nameKey}
                    aria-current={current ? true : undefined}
                    onClick={(event) => {
                      onOpen(line.pot.id, event.currentTarget);
                    }}
                  >
                    {line.pot.name}
                  </button>
                  {compact ? (
                    <span className={`${styles.under} ${styles.fills}`}>{fillsCell(line)}</span>
                  ) : null}
                </th>
                <td>{planCell(line, list)}</td>
                {compact ? null : <td>{fillsCell(line)}</td>}
                <td className={styles.number}>{euros(line.holds)}</td>
              </tr>
            );
          })}
          <tr>
            <th scope="row">{potsCopy.notInPot}</th>
            <td colSpan={span}>
              {rest.plan}
              {rest.waiting === null ? null : <span className={styles.under}>{rest.waiting}</span>}
            </td>
            <td className={styles.number}>{euros(state.notInPot)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{potsCopy.savings}</th>
            {compact ? null : <td />}
            <td>{potsCopy.aMonth(euros(savingsMonth(state)))}</td>
            <td className={styles.number}>{euros(state.balance)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
