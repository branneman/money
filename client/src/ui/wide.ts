// An element's width as its content takes it, kept up to date as it resizes, and null until
// it has been measured, which is before the first paint, so nothing is drawn in the wrong
// form in the meantime.
//
// useWide says whether an element is at least `em` wide, in its own text's em, as a container
// query on it would say. For a screen whose parts differ in more than their styles: the Rules
// screen shows a rule in a panel beside the list when wide, and in a sheet when not.
//
// useWidth gives the width itself, in px, with the element's em in px, for a drawing sized to
// fill it: a chart.
import { useCallback, useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

type Measured = { width: number; em: number };

// The content box, as a container query measures it, and the font size.
const measuredOf = (element: HTMLElement): Measured => {
  const style = getComputedStyle(element);
  const width =
    element.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
  return { width, em: parseFloat(style.fontSize) };
};

// Calls `measured` with the element's measure now, and again each time it resizes.
const useMeasured = (
  ref: RefObject<HTMLElement | null>,
  measured: (measure: Measured) => void,
): void => {
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) throw new Error("there is no element to measure");
    const measure = (): void => {
      measured(measuredOf(element));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref, measured]);
};

export function useWide(ref: RefObject<HTMLElement | null>, em: number): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  const measured = useCallback(
    (measure: Measured) => {
      setWide(measure.width >= em * measure.em);
    },
    [em],
  );
  useMeasured(ref, measured);
  return wide;
}

export function useWidth(ref: RefObject<HTMLElement | null>): Measured | null {
  const [width, setWidth] = useState<Measured | null>(null);
  // The same measure again draws nothing again.
  const measured = useCallback((measure: Measured) => {
    setWidth((previous) =>
      previous !== null && previous.width === measure.width && previous.em === measure.em
        ? previous
        : measure,
    );
  }, []);
  useMeasured(ref, measured);
  return width;
}
