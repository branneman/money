// Placeholder: this screen's heading and a line, until its task replaces it.
import type { ScreenProps } from "../app/screen.ts";
import { copy, labels } from "../copy.ts";

export function Rules({ headingRef }: ScreenProps) {
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.rules}
      </h1>
      <p>{copy.screensComing}</p>
    </>
  );
}
