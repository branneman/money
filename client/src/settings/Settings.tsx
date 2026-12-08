// What the person chooses for themselves: for each of their lenses, the account the
// transactions screen opens on. Each select saves as soon as it changes. A save that another
// device of theirs beat is not made, and the screen then shows what that device saved.
import { defaultAccountOf } from "@money/shared";
import type { PreferencesDocument } from "@money/shared";
import { useId, useState } from "react";

import { failedNotice } from "../app/save-outcome.ts";
import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, settingsCopy } from "../copy.ts";
import { withPreferences } from "../data/store.ts";
import { lensLabel } from "../lens.ts";
import { refused, told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import { withDefaultAccount } from "./preferences.ts";
import styles from "./Settings.module.css";

export function Settings({ store, person, api, csrf, onStore, headingRef }: ScreenProps) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const headingId = useId();
  const { lenses, preferences } = store.data;

  const choose = async (lensKey: string, account: string | null): Promise<void> => {
    setSaving(true);
    setNotice(null);
    try {
      const next = withDefaultAccount(preferences, lenses, lensKey, account);
      const result = await api.savePreferences(csrf, next);
      const keep = (doc: PreferencesDocument): void => onStore((s) => withPreferences(s, doc));
      if (result.kind === "ok") {
        keep(result.document);
        setNotice(told(settingsCopy.saved));
      } else if (result.kind === "stale") {
        keep(result.current);
        setNotice(refused(settingsCopy.stale));
      } else {
        setNotice(failedNotice(result));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.settings}
      </h1>
      <section className={styles.section} aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.heading}>
          {settingsCopy.transactions}
        </h2>
        <p className={styles.hint}>{settingsCopy.opensOn}</p>
        {lenses.map((lens) => (
          <label key={lens.key} className={styles.label}>
            {lensLabel(lens, person)}
            <select
              className={controls.select}
              value={defaultAccountOf(preferences, lens) ?? ""}
              disabled={saving}
              onChange={(event) => {
                const value = event.target.value;
                void choose(lens.key, value === "" ? null : value);
              }}
            >
              <option value="">{settingsCopy.anyAccount}</option>
              {lens.accounts.map((account) => (
                <option key={account} value={account}>
                  {account}
                </option>
              ))}
            </select>
          </label>
        ))}
        <SaveStatus
          message={notice?.text ?? null}
          problem={notice?.problem === true}
          reloadLabel={notice?.reloadLabel ?? null}
        />
      </section>
    </div>
  );
}
