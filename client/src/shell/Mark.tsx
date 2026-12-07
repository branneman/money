// The mark: the calculator's equals key, a round yellow key with a dark "=" on it, drawn as
// icon.svg draws it, and the wordmark beside it. The drawing says nothing the word does not.
import { copy } from "../copy.ts";
import styles from "./Mark.module.css";

export function Mark() {
  return (
    <span className={styles.mark}>
      <svg className={styles.key} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <circle className={styles.face} cx="16" cy="16" r="16" />
        <path className={styles.equals} d="M9 11.5h14v3H9zm0 6h14v3H9z" />
      </svg>
      <span className={styles.word}>{copy.name}</span>
    </span>
  );
}
