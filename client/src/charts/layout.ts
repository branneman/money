export type Plot = { left: number; right: number; top: number; bottom: number };

// The gap between a line's last point and its direct label, in em.
const LABEL_GAP_EM = 0.5;

// The drawing area inside the chart, in px: room left for the amounts, above for the
// reference lines' labels, below for two lines of month axis, and, when the lines have direct
// labels, a gutter at the right as wide as the widest of them (`gutterEm`, 0 for none) and
// a gap.
export const plotOf = (input: {
  width: number;
  height: number;
  em: number;
  yLabelEm: number;
  gutterEm: number;
}): Plot => ({
  left: input.yLabelEm * input.em + 0.5 * input.em,
  right:
    input.width -
    0.5 * input.em -
    (input.gutterEm > 0 ? (input.gutterEm + LABEL_GAP_EM) * input.em : 0),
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

// Where a direct label starts: a gap past the last month's point, so it ends in the gutter.
export const directLabelX = (plot: Plot, count: number, em: number): number =>
  slotCentre(plot, count, count - 1) + LABEL_GAP_EM * em;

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

// Label places moved apart top to bottom as `dodge` does, but none below `lowest`: when one
// would go below it, they are placed from the bottom up instead, the lowest at most at
// `lowest`, keeping their order. Returned in the order given.
export const dodgeWithin = (ys: readonly number[], gap: number, lowest: number): number[] => {
  const down = dodge(ys, gap);
  if (down.every((y) => y <= lowest)) return down;
  const order = ys.map((_, i) => i).sort((a, b) => ys[b] - ys[a]);
  const placed = new Array<number>(ys.length);
  let below = Infinity;
  for (const i of order) {
    below = Math.min(ys[i], lowest, below - gap);
    placed[i] = below;
  }
  return placed;
};
