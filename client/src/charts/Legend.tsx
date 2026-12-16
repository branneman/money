// The legend above a chart: every mark the chart uses, a small drawing of it beside its words.
// The words are the legend; the drawings are hidden from assistive technology.
import type { ReactNode } from "react";

import styles from "./Charts.module.css";

export type LegendMark = "line-in" | "line-out" | "faint" | "bar-in" | "dashed" | "ring";

// Each mark drawn in a 24 by 12 box, as the chart draws it.
function Swatch({ mark }: { mark: LegendMark }): ReactNode {
  const across = (className: string): ReactNode => (
    <line className={className} x1={3} x2={21} y1={6} y2={6} />
  );
  switch (mark) {
    case "line-in":
      return across(`${styles.line} ${styles.in}`);
    case "line-out":
      return across(`${styles.line} ${styles.out}`);
    // A faint line comes in either colour; its swatch is in ink, for the weight alone.
    case "faint":
      return across(`${styles.line} ${styles.ink} ${styles.faint}`);
    case "bar-in":
      return <rect className={`${styles.bar} ${styles.in}`} x={7} y={1} width={10} height={10} />;
    case "dashed":
      return across(styles.dashed);
    // A ring marks a point on either line; its swatch is in ink.
    case "ring":
      return <circle className={`${styles.ring} ${styles.ink}`} cx={12} cy={6} r={4} />;
  }
}

export function Legend({
  items,
}: {
  items: readonly { mark: LegendMark; label: string }[];
}): ReactNode {
  return (
    <ul className={styles.legend}>
      {items.map((item) => (
        <li key={`${item.mark} ${item.label}`} className={styles.item}>
          <svg className={styles.swatch} aria-hidden="true" viewBox="0 0 24 12">
            <Swatch mark={item.mark} />
          </svg>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
