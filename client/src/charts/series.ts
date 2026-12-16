// The mean of the `over` values up to and including each; null until there are that many.
export const runningAverage = (values: readonly number[], over: number): (number | null)[] =>
  values.map((_, i) =>
    i < over - 1
      ? null
      : values.slice(i - over + 1, i + 1).reduce((sum, value) => sum + value, 0) / over,
  );

const tenth = (n: number): string => String(Math.round(n * 10) / 10);

// An SVG path through the points; a null breaks the line, and the next point starts anew.
export const linePath = (points: readonly ({ x: number; y: number } | null)[]): string => {
  let broken = true;
  let path = "";
  for (const point of points) {
    if (point === null) {
      broken = true;
      continue;
    }
    path += `${broken ? "M" : "L"}${tenth(point.x)} ${tenth(point.y)}`;
    broken = false;
  }
  return path;
};
