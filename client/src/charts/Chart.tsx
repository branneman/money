// A chart over months, our own SVG: the euro axis with its gridlines, the month axis, the
// marks the screen draws in it, and the chosen month's rule. It fills its panel's width,
// measured, and draws nothing until measured. The chart is one focusable element, an image
// to assistive technology named by its title: hovering or tapping a month chooses it, and
// with focus ← and → move a month, Home and End go to the ends. The readout and the table,
// outside it, carry the numbers. When the lines have direct labels, the plot leaves a gutter
// at its right for them.
import { useMemo, useRef } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

import { formatMonthShort, formatWholeEuros } from "../format.ts";
import type { Month } from "../totals/months.ts";
import { textWidth, useFaces } from "../ui/text-width.ts";
import { useWidth } from "../ui/wide.ts";
import { monthTicks } from "./axis.ts";
import styles from "./Charts.module.css";
import { chosenAfterKey } from "./chosen.ts";
import { plotOf, slotAt, slotCentre, slotWidth } from "./layout.ts";
import type { Plot } from "./layout.ts";
import { domainOf, roundTicks, scaleLinear } from "./scale.ts";

// What the marks draw with: the plot, the months' count, a month's centre and its slot's
// width, a euro amount's height, all in px, and the chart's em in px. The chart's text is
// its labels', --text-xs, so its em is theirs.
export type Scales = {
  plot: Plot;
  count: number;
  x: (index: number) => number;
  slot: number;
  y: (cents: number) => number;
  em: number;
};

// A 1 px line through the middle of a pixel, so it is drawn sharp.
export const crisp = (at: number): number => Math.round(at - 0.5) + 0.5;

// One empty list, so a chart without direct labels keeps the same one between renders.
const NO_LABELS: readonly string[] = [];

const tickLabel = (cents: number): string => formatWholeEuros(cents, { symbol: true });

export function Chart(props: {
  title: string;
  months: readonly Month[];
  values: readonly (number | null)[];
  height: number;
  narrow: boolean;
  chosen: number;
  onChoose: (index: number) => void;
  // The texts of the direct labels the marks draw, which the gutter is made wide enough for.
  directLabels?: readonly string[];
  children: (scales: Scales) => ReactNode;
}): ReactNode {
  const { title, months, values, height, narrow, chosen, onChoose, children } = props;
  const directLabels = props.directLabels ?? NO_LABELS;
  if (months.length === 0) throw new Error("a chart needs a month");
  const count = months.length;
  const ref = useRef<HTMLDivElement>(null);
  const measured = useWidth(ref);

  const ticks = useMemo(() => roundTicks(...domainOf(values)), [values]);
  // `faces` changes when a face arrives, which changes what textWidth answers.
  const faces = useFaces();
  const yLabelEm = useMemo(
    () => Math.max(...ticks.map((tick) => textWidth(tickLabel(tick)))),
    [ticks, faces],
  );
  const gutterEm = useMemo(
    () => Math.max(0, ...directLabels.map((label) => textWidth(label))),
    [directLabels, faces],
  );

  const scales = useMemo((): Scales | null => {
    if (measured === null) return null;
    const { width, em } = measured;
    const plot = plotOf({ width, height, em, yLabelEm, gutterEm });
    return {
      plot,
      count,
      x: (index) => slotCentre(plot, count, index),
      slot: slotWidth(plot, count),
      y: scaleLinear([ticks[0], ticks[ticks.length - 1]], [plot.bottom, plot.top]),
      em,
    };
  }, [measured, height, yLabelEm, gutterEm, count, ticks]);

  const choose = (event: PointerEvent<HTMLDivElement>): void => {
    if (scales === null) return;
    const left = event.currentTarget.getBoundingClientRect().left;
    onChoose(slotAt(event.clientX - left, scales.plot, count));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const next = chosenAfterKey(event.key, chosen, count);
    if (next === null) return;
    event.preventDefault();
    onChoose(next);
  };

  return (
    <div
      ref={ref}
      className={styles.frame}
      tabIndex={0}
      role="img"
      aria-label={title}
      onKeyDown={onKeyDown}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") choose(event);
      }}
      onPointerDown={choose}
    >
      {scales !== null && measured !== null && (
        <svg
          className={styles.drawing}
          aria-hidden="true"
          width={measured.width}
          height={height}
          viewBox={`0 0 ${measured.width} ${height}`}
        >
          <EuroAxis scales={scales} ticks={ticks} />
          <MonthAxis scales={scales} months={months} narrow={narrow} width={measured.width} />
          {children(scales)}
          <line
            className={styles.chosen}
            x1={crisp(scales.x(chosen))}
            x2={crisp(scales.x(chosen))}
            y1={scales.plot.top}
            y2={scales.plot.bottom}
          />
        </svg>
      )}
    </div>
  );
}

// A hairline at each tick, the one at 0 darker, and each tick's amount right-aligned beside it.
function EuroAxis({ scales, ticks }: { scales: Scales; ticks: readonly number[] }): ReactNode {
  const { plot, y, em } = scales;
  return (
    <>
      {ticks.map((tick) => (
        <line
          key={`grid ${tick}`}
          className={tick === 0 ? `${styles.grid} ${styles.zero}` : styles.grid}
          x1={plot.left}
          x2={plot.right}
          y1={crisp(y(tick))}
          y2={crisp(y(tick))}
        />
      ))}
      {ticks.map((tick) => (
        <text
          key={`label ${tick}`}
          className={styles.label}
          x={plot.left - 0.5 * em}
          y={y(tick)}
          textAnchor="end"
          dominantBaseline="central"
        >
          {tickLabel(tick)}
        </text>
      ))}
    </>
  );
}

// Under the plot, the first month and each January: the short month with its year under it,
// or on a narrow chart the year alone. Centred on its month, but never past either edge.
function MonthAxis(props: {
  scales: Scales;
  months: readonly Month[];
  narrow: boolean;
  width: number;
}): ReactNode {
  const { scales, months, narrow, width } = props;
  const { plot, x, em } = scales;
  const first = plot.bottom + 1.2 * em;
  const second = plot.bottom + 2.3 * em;
  const placed = (text: string, index: number): number => {
    const half = (textWidth(text) * em) / 2;
    return Math.min(width - half, Math.max(half, x(index)));
  };
  return (
    <>
      {monthTicks(months, narrow).map((tick) => {
        const year = tick.month.slice(0, 4);
        const short = formatMonthShort(tick.month);
        return (
          <g key={tick.month}>
            {tick.showsMonth && (
              <text
                className={styles.label}
                x={placed(short, tick.index)}
                y={first}
                textAnchor="middle"
              >
                {short}
              </text>
            )}
            <text
              className={styles.label}
              x={placed(year, tick.index)}
              y={tick.showsMonth ? second : first}
              textAnchor="middle"
            >
              {year}
            </text>
          </g>
        );
      })}
    </>
  );
}
