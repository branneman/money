// Where the lens switch goes in the top bar: a fixed size, so the bar does not move
// whether the switch is there or not.
import type { ReactNode } from "react";

import styles from "./LensSlot.module.css";

export function LensSlot({ children }: { children?: ReactNode }) {
  return <div className={styles.slot}>{children}</div>;
}
