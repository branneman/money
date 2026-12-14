// Whether an element is at least `em` wide, in its own text's em, as a container query on it
// would say, kept up to date as it resizes. For a screen whose parts differ in more than their
// styles: the Rules screen shows a rule in a panel beside the list when wide, and in a sheet
// when not. Null until the element has been measured, which is before the first paint, so
// nothing is opened in the wrong form in the meantime.
import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

export function useWide(ref: RefObject<HTMLElement | null>, em: number): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) throw new Error("there is no element to measure");
    // The content box, as a container query measures it.
    const measure = (): void => {
      const style = getComputedStyle(element);
      const width =
        element.clientWidth -
        parseFloat(style.paddingInlineStart) -
        parseFloat(style.paddingInlineEnd);
      setWide(width >= em * parseFloat(style.fontSize));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref, em]);
  return wide;
}
