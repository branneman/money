// A takes-over list's ticks, in the sections takesSections gives: those without a group as
// they are, each group under its own name, so a long list reads as the categories screen does.
import { Fragment } from "react";
import type { ReactNode } from "react";

import { categoriesCopy } from "../copy.ts";
import sheet from "../ui/Sheet.module.css";
import type { TakesSection } from "./totals.ts";

export function TakesTicks({
  sections,
  tick,
}: {
  sections: readonly TakesSection[];
  // One option's tick, with its key.
  tick: (option: string) => ReactNode;
}) {
  return sections.map((section, index) =>
    section.group === null ? (
      <Fragment key={`none-${index}`}>{section.options.map(tick)}</Fragment>
    ) : (
      <fieldset key={section.group} className={`${sheet.group} ${sheet.tickGroup}`}>
        <legend className={sheet.subLegend}>{categoriesCopy.groupNames[section.group]}</legend>
        {section.options.map(tick)}
      </fieldset>
    ),
  );
}
