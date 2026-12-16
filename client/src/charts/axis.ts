import type { Month } from "../totals/months.ts";

export type MonthTick = { index: number; month: Month; showsMonth: boolean };

// A tick at the first month and at each January. The first is left out when it is not a
// January and one comes within the next three months, where the two would collide.
export const monthTicks = (months: readonly Month[], narrow: boolean): MonthTick[] => {
  const isJanuary = (month: Month): boolean => month.endsWith("-01");
  const crowded = months.slice(1, 4).some(isJanuary);
  return months.flatMap((month, index) => {
    const wanted = index === 0 ? isJanuary(month) || !crowded : isJanuary(month);
    return wanted ? [{ index, month, showsMonth: !narrow }] : [];
  });
};
