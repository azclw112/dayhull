/** A box on the screen, in viewport pixels. */
export type Box = { left: number; top: number; right: number; bottom: number };
export type Size = { width: number; height: number };
export type PeekSide = "right" | "left" | "below" | "above";
/** Where the peek goes, and how tall it may be there without covering its row or leaving the window. */
export type PeekAt = { x: number; y: number; side: PeekSide; room: number };

/** Between the widget's edge and the peek beside it. */
const SIDE_GAP = 12;
/** Between the row and a peek under or over it. */
const ROW_GAP = 6;
/** The peek stays this far inside the window. */
export const PEEK_MARGIN = 12;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/**
 * Where a card's peek goes: beside the row's widget, towards the middle of the window (right of the left column,
 * left of the right one), else the other side; with no room on either, under the row, else over it, whichever has
 * more room when it fits neither, cut to that room. Beside, its top lines up with the row; it stays inside the window.
 */
export function peekPlace(row: Box, lane: Box, size: Size, view: Size): PeekAt {
  const { width, height } = size;
  const tall = view.height - 2 * PEEK_MARGIN;
  const top = clamp(row.top, PEEK_MARGIN, view.height - PEEK_MARGIN - height);
  const right = { x: lane.right + SIDE_GAP, y: top, side: "right" as const, room: tall };
  const left = { x: lane.left - SIDE_GAP - width, y: top, side: "left" as const, room: tall };
  const fitsRight = right.x + width <= view.width - PEEK_MARGIN;
  const fitsLeft = left.x >= PEEK_MARGIN;
  const towardsMiddle = (lane.left + lane.right) / 2 < view.width / 2 ? "right" : "left";
  if (towardsMiddle === "right" && fitsRight) return right;
  if (fitsLeft) return left;
  if (fitsRight) return right;

  const x = clamp(row.left, PEEK_MARGIN, view.width - PEEK_MARGIN - width);
  const below = row.bottom + ROW_GAP;
  const roomBelow = view.height - PEEK_MARGIN - below;
  const roomAbove = row.top - ROW_GAP - PEEK_MARGIN;
  if (roomBelow >= height || roomBelow >= roomAbove)
    return { x, y: below, side: "below", room: Math.max(0, roomBelow) };
  return {
    x,
    y: row.top - ROW_GAP - Math.min(height, roomAbove),
    side: "above",
    room: Math.max(0, roomAbove),
  };
}
