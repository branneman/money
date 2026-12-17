// The tabs, Date ranges only while there is a dated rule, in the order the rules are checked, each with how many rules it holds, and
// under them a line saying where the open tab's rules come in that order. When any Common rules
// overlap, the Common key carries the signal: they need a hand.
import { rulesCopy } from "../copy.ts";
import { tabsShown } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { formatCount } from "../format.ts";
import controls from "../ui/controls.module.css";
import styles from "./Rules.module.css";

export function RuleTabs({
  tab,
  counts,
  overlapping,
  onTab,
}: {
  tab: Tab;
  counts: Readonly<Record<Tab, number>>;
  // The pairs of Common rules that share transactions.
  overlapping: number;
  onTab: (tab: Tab) => void;
}) {
  return (
    <div className={styles.tabs}>
      <div role="group" aria-label={rulesCopy.tabsLabel} className={styles.tabKeys}>
        {tabsShown(counts).map((key, index) => {
          const signal = key === "common" && overlapping > 0;
          // Each › goes with the key after it, so a row that wraps never ends on one.
          return (
            <span key={key} className={styles.tabStep}>
              {index === 0 ? null : (
                <span className={styles.tabsBetween} aria-hidden="true">
                  {rulesCopy.tabsBetween}
                </span>
              )}
              <button
                type="button"
                className={`${controls.button} ${styles.tab}`}
                aria-pressed={key === tab}
                onClick={() => onTab(key)}
              >
                <span className={signal ? styles.signal : undefined}>{rulesCopy.tabs[key]}</span>
                <span className={`${styles.tabCount} tabular`}>{formatCount(counts[key])}</span>
                {signal ? (
                  <span className="visually-hidden">
                    {rulesCopy.overlapping(formatCount(overlapping))}
                  </span>
                ) : null}
              </button>
            </span>
          );
        })}
      </div>
      <p className={styles.hint}>{rulesCopy.tabLines[tab]}</p>
    </div>
  );
}
