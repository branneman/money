// Leave out one-offs: the checkbox above a looking-back screen's numbers, in the ticks' style
// that Rules and Transactions use. The screen shows it only when the lens has a one-off.
import type { ReactNode } from "react";

import { oneOffCopy } from "../copy.ts";
import sheet from "./Sheet.module.css";

export function OneOffSwitch(props: { on: boolean; onChange: (on: boolean) => void }): ReactNode {
  const { on, onChange } = props;
  return (
    <label className={sheet.tick}>
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {oneOffCopy.leaveOut}
    </label>
  );
}
