// What a screen leaves behind for when the person comes back to it, such as the
// transactions' search and filters. Held in the page's memory by the app around the screens,
// never in the device's storage: it outlasts a change of screen, and a reload forgets it, as
// it forgets everything else the page holds. What is read back is unknown until the screen
// has checked it; whatever it does not recognise is left unused, and it opens as it always
// did.
export type Memory = {
  recall: (key: string) => unknown;
  keep: (key: string, value: unknown) => void;
};

export const pageMemory = (): Memory => {
  const held = new Map<string, unknown>();
  return {
    recall: (key) => held.get(key) ?? null,
    keep: (key, value) => {
      held.set(key, value);
    },
  };
};
