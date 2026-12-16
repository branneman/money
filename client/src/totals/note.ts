// Where a category's description is drawn: under its name, from the name's start, or above
// it when there is no room below. It never leaves the window: a note too wide for what the
// name leaves on its right moves left, and it keeps a margin from every edge.

export type Box = { top: number; bottom: number; left: number };
export type Size = { width: number; height: number };

// The space between the name and its note, and between the note and the window's edge.
export const NOTE_GAP = 4;
export const NOTE_MARGIN = 8;

export const placeNote = (name: Box, note: Size, window: Size): { top: number; left: number } => {
  const below = name.bottom + NOTE_GAP;
  const fitsBelow = below + note.height <= window.height - NOTE_MARGIN;
  const above = name.top - NOTE_GAP - note.height;
  const top = fitsBelow || above < NOTE_MARGIN ? below : above;
  const left = Math.max(NOTE_MARGIN, Math.min(name.left, window.width - NOTE_MARGIN - note.width));
  return { top, left };
};
