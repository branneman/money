// The lens switch: which of the person's owner sets the screens show. A native select, as
// the theme control is. With one lens there is nothing to switch, so nothing is drawn.
import type { OwnerSet } from "@money/shared";
import type { ChangeEvent } from "react";

import { labels } from "../copy.ts";
import { lensLabel } from "../lens.ts";
import controls from "../ui/controls.module.css";

export function LensSwitch({
  lenses,
  lens,
  person,
  onChange,
}: {
  lenses: readonly OwnerSet[];
  lens: OwnerSet;
  person: string;
  onChange: (key: string) => void;
}) {
  if (lenses.length < 2) return null;
  const change = (event: ChangeEvent<HTMLSelectElement>): void => {
    onChange(event.currentTarget.value);
  };
  return (
    <label>
      <span className="visually-hidden">{labels.lens}</span>
      <select className={controls.barKey} value={lens.key} onChange={change}>
        {lenses.map((set) => (
          <option key={set.key} value={set.key}>
            {lensLabel(set, person)}
          </option>
        ))}
      </select>
    </label>
  );
}
