export type Plot = { left: number; right: number; top: number; bottom: number };

// The drawing area inside the chart, in px: room left for the amounts, above for direct
// labels, and below for two lines of month axis.
export const plotOf = (input: {
  width: number;
  height: number;
  em: number;
  yLabelEm: number;
}): Plot => ({
  left: input.yLabelEm * input.em + 0.5 * input.em,
  right: input.width - 0.5 * input.em,
  top: 1.5 * input.em,
  bottom: input.height - 2.5 * input.em,
});

export const slotWidth = (plot: Plot, count: number): number => (plot.right - plot.left) / count;

export const slotCentre = (plot: Plot, count: number, index: number): number =>
  plot.left + slotWidth(plot, count) * (index + 0.5);

// The slot under x; a point beyond either edge is the first or the last.
export const slotAt = (x: number, plot: Plot, count: number): number =>
  Math.min(count - 1, Math.max(0, Math.floor((x - plot.left) / slotWidth(plot, count))));

// A bar leaves a gap of a fifth of its slot, and at least a pixel.
export const barWidth = (slot: number): number => slot - Math.max(1, slot / 5);

// Label baselines moved apart: top to bottom each is at least `gap` below the one above.
// Returned in the order given.
export const dodge = (ys: readonly number[], gap: number): number[] => {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b]);
  const placed = new Array<number>(ys.length);
  let previous = -Infinity;
  for (const i of order) {
    previous = Math.max(ys[i], previous + gap);
    placed[i] = previous;
  }
  return placed;
};

// Label baselines moved apart upwards: bottom to top each is at least `gap` above the one
// below, so the lowest stays where it is. Returned in the order given.
export const dodgeUp = (ys: readonly number[], gap: number): number[] =>
  dodge(
    ys.map((y) => -y),
    gap,
  ).map((y) => -y);
