// The mean of the `over` values up to and including each; null until there are that many.
export const runningAverage = (values: readonly number[], over: number): (number | null)[] =>
  values.map((_, i) =>
    i < over - 1
      ? null
      : values.slice(i - over + 1, i + 1).reduce((sum, value) => sum + value, 0) / over,
  );

const tenth = (n: number): string => String(Math.round(n * 10) / 10);

// An SVG path through the points; a null breaks the line, and the next point starts anew. A
// point with no neighbour is drawn to itself, since a move alone paints nothing, while a line
// of no length paints its round cap: a dot.
export const linePath = (points: readonly ({ x: number; y: number } | null)[]): string =>
  runsOf(points)
    .map((run) => {
      const [first, ...rest] = run.map((point) => `${tenth(point.x)} ${tenth(point.y)}`);
      return `M${first}${(rest.length === 0 ? [first] : rest).map((at) => `L${at}`).join("")}`;
    })
    .join("");

// The points between the nulls, each run in order.
const runsOf = <T>(points: readonly (T | null)[]): T[][] => {
  const runs: T[][] = [];
  let run: T[] = [];
  for (const point of points) {
    if (point !== null) {
      run.push(point);
      continue;
    }
    if (run.length > 0) runs.push(run);
    run = [];
  }
  if (run.length > 0) runs.push(run);
  return runs;
};
