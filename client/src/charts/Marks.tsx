// The marks a chart draws in its plot, each from the chart's scales: lines, bars, rings round
// a point, a dashed reference line, and the labels beside the lines' right ends. Money in and
// money out in their two colours, through the classes; positions as SVG attributes.
import type { ReactNode } from "react";

import type { Scales } from "./Chart.tsx";
import { crisp } from "./Chart.tsx";
import styles from "./Charts.module.css";
import { barWidth, directLabelX, dodgeUp, dodgeWithin } from "./layout.ts";
import { linePath } from "./series.ts";

type Tone = "in" | "out";

// A line through each month's value, broken where a month has none: 2 px, or faint, 1 px at
// 35% opacity. Round caps, so a month alone between gaps still shows as a dot.
export function Line(props: {
  scales: Scales;
  values: readonly (number | null)[];
  tone: Tone;
  faint?: boolean;
}): ReactNode {
  const { scales, values, tone, faint = false } = props;
  const points = values.map((value, index) =>
    value === null ? null : { x: scales.x(index), y: scales.y(value) },
  );
  const classes = [styles.line, styles[tone], ...(faint ? [styles.faint] : [])];
  return <path className={classes.join(" ")} d={linePath(points)} />;
}

// A bar per month, centred on its slot with a gap either side, from 0 up to its value, or
// down to it when the value is below 0.
export function Bars(props: { scales: Scales; values: readonly number[]; tone: "in" }): ReactNode {
  const { scales, values, tone } = props;
  const width = barWidth(scales.slot);
  const zero = scales.y(0);
  return (
    <>
      {values.map((value, index) => {
        const top = scales.y(value);
        return (
          <rect
            key={index}
            className={`${styles.bar} ${styles[tone]}`}
            x={scales.x(index) - width / 2}
            y={Math.min(top, zero)}
            width={width}
            height={Math.abs(zero - top)}
          />
        );
      })}
    </>
  );
}

// A ring round each point, in its line's or bar's colour, hollow in the panel's.
export function Rings(props: {
  scales: Scales;
  points: readonly { index: number; value: number }[];
  tone: Tone;
}): ReactNode {
  const { scales, points, tone } = props;
  return (
    <>
      {points.map((point) => (
        <circle
          key={point.index}
          className={`${styles.ring} ${styles[tone]}`}
          cx={scales.x(point.index)}
          cy={scales.y(point.value)}
          r={4}
        />
      ))}
    </>
  );
}

// A dashed hairline across the plot at each value, its label above its right end. Labels too
// close are moved apart, a line of their text apart, the upper one up, so the lowest label
// stays by its line and never drops onto the month axis.
export function References(props: {
  scales: Scales;
  lines: readonly { value: number; label: string }[];
}): ReactNode {
  const { scales, lines } = props;
  const { plot, em } = scales;
  const at = lines.map((line) => crisp(scales.y(line.value)));
  const baselines = dodgeUp(
    at.map((y) => y - 0.4 * em),
    1.1 * em,
  );
  return (
    <>
      {lines.map((line, i) => (
        <line
          key={`line ${line.label}`}
          className={styles.dashed}
          x1={plot.left}
          x2={plot.right}
          y1={at[i]}
          y2={at[i]}
        />
      ))}
      {lines.map((line, i) => (
        <text
          key={`label ${line.label}`}
          className={`${styles.label} ${styles.halo}`}
          x={plot.right}
          y={baselines[i]}
          textAnchor="end"
        >
          {line.label}
        </text>
      ))}
    </>
  );
}

// Each line's name beside its last point, in its colour, left-aligned in the gutter the
// chart leaves for it (the chart's `directLabels`). Labels too close are moved apart, a line
// of their text apart, and none goes below the plot onto the month axis: there they move up.
export function DirectLabels(props: {
  scales: Scales;
  labels: readonly { text: string; value: number; tone: Tone | "ink" }[];
}): ReactNode {
  const { scales, labels } = props;
  const { plot, count, em } = scales;
  const middles = dodgeWithin(
    labels.map((label) => scales.y(label.value)),
    1.1 * em,
    plot.bottom - 0.5 * em,
  );
  const x = directLabelX(plot, count, em);
  return (
    <>
      {labels.map((label, i) => (
        <text
          key={label.text}
          className={`${styles.label} ${styles.named} ${styles[label.tone]} ${styles.halo}`}
          x={x}
          y={middles[i]}
          textAnchor="start"
          dominantBaseline="central"
        >
          {label.text}
        </text>
      ))}
    </>
  );
}
