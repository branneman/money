// Where the lens switcher goes, in 5c. Empty for now, but in its place and at its size, so
// the top bar does not move when it arrives.
import styles from "./LensSlot.module.css";

export function LensSlot() {
  return (
    <div className={styles.slot}>
      <div className={styles.placeholder} aria-hidden="true" />
    </div>
  );
}
