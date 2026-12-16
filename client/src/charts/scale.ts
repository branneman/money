// The least and greatest of the values that are not null, with 0 always inside.
export const domainOf = (values: readonly (number | null)[]): [number, number] => {
  const present = values.filter((value): value is number => value !== null);
  return [Math.min(0, ...present), Math.max(0, ...present)];
};

const steps = (): number[] =>
  Array.from({ length: 12 }, (_, k) => [1, 2, 5].map((m) => m * 10 ** (k + 2))).flat();

// Round values for an axis, in cents: whole-euro steps of 1, 2 or 5 times a power of ten,
// four to six of them, with 0 among them.
export const roundTicks = (min: number, max: number): number[] => {
  for (const step of steps()) {
    const bottom = Math.floor(min / step) * step + 0;
    const top = Math.ceil(max / step) * step + 0;
    const count = (top - bottom) / step + 1;
    if (count > 6) continue;
    const padded = Math.max(count, 4);
    return Array.from({ length: padded }, (_, i) => bottom + i * step);
  }
  throw new Error("no round step fits the values");
};

// Maps the domain onto the range; give the range top to bottom for a chart.
export const scaleLinear = (
  domain: readonly [number, number],
  range: readonly [number, number],
): ((value: number) => number) => {
  if (domain[0] === domain[1]) throw new Error("a scale needs a domain that is not empty");
  const span = domain[1] - domain[0];
  return (value) => range[0] + ((value - domain[0]) / span) * (range[1] - range[0]);
};
