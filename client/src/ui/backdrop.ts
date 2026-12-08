// Whether a press on a sheet fell on its backdrop. A modal dialog's backdrop sends its presses
// to the dialog itself, as a press on the dialog's own padding would, so the point is held
// against the dialog's box: outside it is the backdrop.
export type Box = { left: number; top: number; right: number; bottom: number };

export const outsideBox = (box: Box, x: number, y: number): boolean =>
  x < box.left || x > box.right || y < box.top || y > box.bottom;
