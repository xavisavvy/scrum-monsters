/**
 * Round-table seat geometry (Phase 57: D-01, D-03, D-04, D-34).
 *
 * Pure and total: a seat position is a function of (seatIndex, team, layout)
 * only, so seats never shift when someone else joins or leaves. No React, no
 * DOM measurement.
 *
 * Coordinates are percent of the table box (the oval's bounding box).
 *
 * Wide layout (container >= 640px, 2:1 oval):
 *   - rim seats 0..5 per team over -70..+70 degrees (28 degree step) around
 *     each half's centre; Developers on the left, QA on the right, index 0 at
 *     the top of each half.
 *   - stool ring 1 holds indices 6..15, ring 2 holds 16..25 (10 per half,
 *     140/9 degree step) on larger concentric ellipses:
 *     RING_FX = 0.12 / RING_FY = 0.25 added per ring to the radius factor.
 *   - indices 26+ wrap into rows below the table inside the team's half:
 *     7 per row, columns 6..44 percent (mirrored for QA), first row at y = 135,
 *     row step 16 percent.
 *
 * Portrait layout (container < 640px, tall 3:5 oval):
 *   - rim seats 0..5 down each long side (Developers x = 4, QA x = 96),
 *     y = 15 + 14 * i.
 *   - stools 6..11 in a column 14 percent outside the rim (x = -10 / 110) with
 *     a half-step vertical stagger (y = 22 + 14 * j).
 *   - indices 12+ wrap into rows below the table: 3 per row, columns 10/25/40
 *     (mirrored for QA), first row at y = 112, row step 12 percent.
 *
 * Width stays bounded so a 320px phone never scrolls sideways (T-57-06).
 */

export type TableLayout = 'wide' | 'portrait';
export type SeatTeam = 'developers' | 'qa';

export const TABLE_SEATS_PER_TEAM = 6;
export const PORTRAIT_BREAKPOINT_PX = 640;
/** Narrowest container that still uses the wide oval on a landscape screen. */
export const LANDSCAPE_WIDE_MIN_PX = 576;
/**
 * Wide tables narrower than this are compact: a taller oval (1.6:1, not 2:1),
 * smaller avatars and small cards, so rim seats keep clear of each other.
 */
export const WIDE_COMPACT_MAX_PX = 800;
/**
 * A compact wide table pulls seats toward the centre line by this factor, so
 * the outer seats' name rows (up to 116px with the host actions button) stay
 * on screen.
 */
export const COMPACT_INSET = 0.95;
export const FLIP_BEAT_MS = 300;

export interface SeatPosition {
  x: number;
  y: number;
  /** Degrees, direction from the seat toward the table centre. */
  angle: number;
  /** 0 = table rim, 1+ = stools / rows outside the rim. */
  ring: number;
}

const MAX_INDEX = 10_000;
const RIM_STEP_DEG = 28;
const STOOL_PER_RING = 10;
const RING_FX = 0.12;
const RING_FY = 0.25;
const WIDE_ROW_COLS = 7;
const WIDE_ROW_START_Y = 135;
const WIDE_ROW_STEP_Y = 16;
const PORTRAIT_ROW_COLS = 3;
const PORTRAIT_ROW_START_Y = 112;
const PORTRAIT_ROW_STEP_Y = 12;

/**
 * Wide at 640px and up. Below that the tall phone oval is used, except on a
 * landscape screen: there the 60svh height cap would squeeze the tall oval to a
 * sliver (135px wide on a 667x375 phone), so the wide oval is used down to 576px,
 * the narrowest compact oval where four rim seats per side clear each other.
 */
export function getTableLayout(
  containerWidth: number,
  viewport?: { width: number; height: number },
): TableLayout {
  if (containerWidth >= PORTRAIT_BREAKPOINT_PX) return 'wide';
  const landscape = !!viewport && viewport.width > viewport.height;
  return landscape && containerWidth >= LANDSCAPE_WIDE_MIN_PX ? 'wide' : 'portrait';
}

function sanitizeIndex(i: number): number {
  if (!Number.isFinite(i)) return 0;
  return Math.min(MAX_INDEX, Math.floor(Math.max(0, i)));
}

function withAngle(x: number, y: number, ring: number): SeatPosition {
  const angle = (Math.atan2(50 - y, 50 - x) * 180) / Math.PI;
  return { x, y, angle, ring };
}

/** Column x for a row slot, mirrored for QA. First column is outermost. */
function rowX(team: SeatTeam, x: number): number {
  return team === 'developers' ? x : 100 - x;
}

function wideEllipse(team: SeatTeam, degFromTop: number, fx: number, fy: number): { x: number; y: number } {
  // degFromTop in -70..70, -70 = top of the half.
  const a = ((team === 'developers' ? 180 + degFromTop : -degFromTop) * Math.PI) / 180;
  return { x: 50 + 50 * fx * Math.cos(a), y: 50 - 50 * fy * Math.sin(a) };
}

function widePosition(index: number, team: SeatTeam): SeatPosition {
  if (index < TABLE_SEATS_PER_TEAM) {
    const p = wideEllipse(team, -70 + index * RIM_STEP_DEG, 1, 1);
    return withAngle(p.x, p.y, 0);
  }
  const stoolIdx = index - TABLE_SEATS_PER_TEAM;
  const ring = Math.floor(stoolIdx / STOOL_PER_RING) + 1;
  if (ring <= 2) {
    const j = stoolIdx % STOOL_PER_RING;
    const deg = -70 + (j * 140) / (STOOL_PER_RING - 1);
    const p = wideEllipse(team, deg, 1 + RING_FX * ring, 1 + RING_FY * ring);
    return withAngle(p.x, p.y, ring);
  }
  const k = stoolIdx - 2 * STOOL_PER_RING;
  const row = Math.floor(k / WIDE_ROW_COLS);
  const col = k % WIDE_ROW_COLS;
  const x = rowX(team, 6 + (col * 38) / (WIDE_ROW_COLS - 1));
  return withAngle(x, WIDE_ROW_START_Y + row * WIDE_ROW_STEP_Y, 3);
}

function portraitPosition(index: number, team: SeatTeam): SeatPosition {
  if (index < TABLE_SEATS_PER_TEAM) {
    return withAngle(rowX(team, 4), 15 + 14 * index, 0);
  }
  if (index < 2 * TABLE_SEATS_PER_TEAM) {
    const j = index - TABLE_SEATS_PER_TEAM;
    return withAngle(rowX(team, -10), 22 + 14 * j, 1);
  }
  const k = index - 2 * TABLE_SEATS_PER_TEAM;
  const row = Math.floor(k / PORTRAIT_ROW_COLS);
  const col = k % PORTRAIT_ROW_COLS;
  return withAngle(rowX(team, 10 + col * 15), PORTRAIT_ROW_START_Y + row * PORTRAIT_ROW_STEP_Y, 2);
}

export function getSeatPosition(
  seatIndex: number,
  team: SeatTeam,
  layout: TableLayout,
  compact = false,
): SeatPosition {
  const index = sanitizeIndex(seatIndex);
  if (layout !== 'wide') return portraitPosition(index, team);
  const p = widePosition(index, team);
  return compact ? withAngle(50 + (p.x - 50) * COMPACT_INSET, p.y, p.ring) : p;
}

/** Left-to-right (then top-to-bottom) rank used to stagger the flip. */
export function getFlipRanks(seats: ReadonlyArray<{ id: string; x: number; y: number }>): Map<string, number> {
  const sorted = [...seats].sort((a, b) => a.x - b.x || a.y - b.y);
  const ranks = new Map<string, number>();
  sorted.forEach((s, i) => ranks.set(s.id, i));
  return ranks;
}

export function getFlipDelayMs(rank: number, count: number): number {
  return FLIP_BEAT_MS + rank * Math.min(40, 600 / Math.max(1, count));
}
