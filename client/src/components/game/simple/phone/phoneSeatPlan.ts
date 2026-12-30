/*
 * Who sits where on the phone's Simple table (67-UI-SPEC "The table").
 * Pixels from the table area's top left corner.
 */
import type { SeatTeam } from '../table/tableGeometry';

export type SeatShape = 'rows' | 'pairs';
export type SeatSide = 'left' | 'right';

/** Has no vote on purpose: a place must never give one away. */
export interface PlanVoter {
  id: string;
  team: SeatTeam;
  seatIndex?: number;
}

interface PlanBox {
  team: SeatTeam;
  shape: SeatShape;
  side: SeatSide;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SeatBox extends PlanBox {
  id: string;
}

export interface MoreBox extends PlanBox {
  hiddenIds: string[];
}

export interface SeatPlan {
  rowHeight: number;
  /** The rounded table behind the seats. */
  board: { x: number; y: number; width: number; height: number };
  seats: SeatBox[];
  more: MoreBox[];
}

/** Smallest height that is easy to tap. */
const MIN_ROW = 44;
const MAX_ROW: Record<SeatShape, number> = { rows: 64, pairs: 80 };
/** Both teams share these; a team always gets its own half of them. */
const SHARED_PLACES = 16;
const TEAM_PLACES = 8;
const BOARD_INSET_X = 14;
const BOARD_INSET_Y = 2;

const isSeatNumber = (n: number | undefined): n is number => Number.isInteger(n) && (n as number) >= 0;
const seatNumber = (v: PlanVoter) => (isSeatNumber(v.seatIndex) ? v.seatIndex : Infinity);

/** By the server's seat number; a missing or broken one comes last, by id. */
export function seatOrder<T extends PlanVoter>(voters: readonly T[], team: SeatTeam): T[] {
  return voters
    .filter(v => v.team === team)
    .sort((a, b) => {
      const [na, nb] = [seatNumber(a), seatNumber(b)];
      if (na !== nb) return na < nb ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

interface TeamPlan {
  shape: SeatShape;
  columns: number;
  lines: number;
  /** Place of each shown voter. */
  places: { id: string; place: number }[];
  more: { place: number; hiddenIds: string[] } | null;
}

function planTeam(
  voters: PlanVoter[],
  otherCount: number,
  ownId: string | undefined,
  maxLines: number
): TeamPlan {
  // A team alone at the table takes both halves.
  const halves = otherCount === 0 ? 2 : 1;
  const allowance = Math.max(TEAM_PLACES, SHARED_PLACES - otherCount);

  // Whoever has no number of their own sits after those who have one.
  const taken = new Set<number>();
  const numbered: PlanVoter[] = [];
  const unnumbered: PlanVoter[] = [];
  for (const v of voters) {
    const n = seatNumber(v);
    if (n === Infinity || taken.has(n)) {
      unnumbered.push(v);
    } else {
      taken.add(n);
      numbered.push(v);
    }
  }
  const ordered = [...numbered, ...unnumbered];
  const firstFree = numbered.length > 0 ? seatNumber(numbered[numbered.length - 1]) + 1 : 0;
  const slots = firstFree + unnumbered.length;

  const keepGaps = slots <= Math.min(allowance, 2 * halves * maxLines);
  const want = keepGaps ? slots : Math.min(ordered.length, allowance);
  const single = want <= halves * maxLines;
  const columns = single ? halves : 2 * halves;
  const placeCount = Math.min(want, columns * maxLines);

  let shown = ordered;
  let more: TeamPlan['more'] = null;
  if (ordered.length > placeCount) {
    shown = ordered.slice(0, placeCount - 1);
    const own = ordered.slice(placeCount - 1).find(v => v.id === ownId);
    if (own) shown[shown.length - 1] = own;
    const shownIds = new Set(shown.map(v => v.id));
    more = {
      place: placeCount - 1,
      hiddenIds: ordered.filter(v => !shownIds.has(v.id)).map(v => v.id),
    };
  }

  return {
    shape: single ? 'rows' : 'pairs',
    columns,
    lines: Math.ceil(placeCount / columns),
    places: shown.map((v, i) => ({
      id: v.id,
      place: !keepGaps ? i : i < numbered.length ? seatNumber(v) : firstFree + i - numbered.length,
    })),
    more,
  };
}

/** Null while there is no room for even one line, as before the first measurement. */
export function planSeats({ voters, ownId, width, height }: {
  voters: PlanVoter[];
  ownId: string | undefined;
  width: number;
  height: number;
}): SeatPlan | null {
  const maxLines = Math.floor(height / MIN_ROW);
  if (!(width > 0) || !(maxLines >= 1)) return null;

  const byTeam = { developers: seatOrder(voters, 'developers'), qa: seatOrder(voters, 'qa') };
  const teams = (['developers', 'qa'] as const)
    .filter(team => byTeam[team].length > 0)
    .map(team => {
      const otherCount = byTeam[team === 'qa' ? 'developers' : 'qa'].length;
      return { team, alone: otherCount === 0, ...planTeam(byTeam[team], otherCount, ownId, maxLines) };
    });

  const lines = Math.max(1, ...teams.map(t => t.lines));
  // Both halves share one row height, so their lines stay level.
  const tallest = teams.some(t => t.shape === 'pairs') ? MAX_ROW.pairs : MAX_ROW.rows;
  const rowHeight = Math.min(tallest, Math.floor(height / lines));
  const top = Math.floor((height - lines * rowHeight) / 2);

  const seats: SeatBox[] = [];
  const more: MoreBox[] = [];
  for (const t of teams) {
    const areaWidth = t.alone ? width : width / 2;
    const left = !t.alone && t.team === 'qa' ? width / 2 : 0;
    const seatWidth = areaWidth / t.columns;
    const boxAt = (place: number): PlanBox => {
      const column = place % t.columns;
      const x = left + column * seatWidth;
      return {
        team: t.team,
        shape: t.shape,
        side: x < width / 2 ? 'left' : 'right',
        x,
        y: top + Math.floor(place / t.columns) * rowHeight,
        width: seatWidth,
        height: rowHeight,
      };
    };
    for (const { id, place } of t.places) seats.push({ id, ...boxAt(place) });
    if (t.more) more.push({ hiddenIds: t.more.hiddenIds, ...boxAt(t.more.place) });
  }

  return {
    rowHeight,
    board: {
      x: BOARD_INSET_X,
      y: top + BOARD_INSET_Y,
      width: Math.max(0, width - 2 * BOARD_INSET_X),
      height: lines * rowHeight - 2 * BOARD_INSET_Y,
    },
    seats,
    more,
  };
}

const LINE_HEIGHT = 16;
const CHAR_WIDTH = 12;
/** How far `.seat-bob` lifts the hero. */
const BOB_PX = 2;
const GAP = 4;
const ROW_CARD_MARGIN = 8;
const PAIR_PADDING = 2;

const charsIn = (px: number) => Math.max(1, Math.floor(px / CHAR_WIDTH));

/** Sizes inside a seat (67-UI-SPEC "A seat"). `wideCard` is for values like 256. */
export function seatParts(
  { shape, width, height }: { shape: SeatShape; width: number; height: number },
  wideCard: boolean
): { heroPx: number; cardWidth: number; cardHeight: number; nameLines: number; charsPerLine: number; bob: boolean } {
  const cardWidth = wideCard ? 40 : 28;

  if (shape === 'rows') {
    const heroPx = height >= 52 && width >= 171 ? 40 : 32;
    return {
      heroPx,
      cardWidth,
      cardHeight: height >= 52 ? 40 : 32,
      nameLines: height >= 56 ? 3 : 2,
      charsPerLine: charsIn(width - heroPx - cardWidth - 2 * GAP - ROW_CARD_MARGIN),
      bob: true,
    };
  }

  const nameLines = height >= 60 ? 2 : 1;
  const inner = width - 2 * PAIR_PADDING;
  const above = height - nameLines * LINE_HEIGHT;
  const heroPx = Math.max(0, Math.floor(Math.min(40, above, inner - GAP - cardWidth)));
  return {
    heroPx,
    cardWidth,
    cardHeight: heroPx,
    nameLines,
    charsPerLine: charsIn(inner),
    // Counts on the hero being centred above the name: half the spare room is over it.
    bob: above - heroPx >= 2 * BOB_PX,
  };
}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null;

/** Characters as people see them, so an emoji or an accented letter stays in one piece. */
const characters = (text: string) =>
  segmenter ? Array.from(segmenter.segment(text), s => s.segment) : Array.from(text);

/** The whole text in at most `lines` lines, or null. */
function wrap(chars: string[], perLine: number, lines: number): string[] | null {
  if (chars.length <= perLine) return [chars.join('')];
  if (lines <= 1) return null;
  const space = chars.lastIndexOf(' ', perLine);
  if (space > 0) {
    const rest = wrap(chars.slice(space + 1), perLine, lines - 1);
    if (rest) return [chars.slice(0, space).join(''), ...rest];
  }
  // Two letters go down rather than one: "Stephan" + "ie", not "Stephani" + "e".
  const cut = chars.length === perLine + 1 ? perLine - 1 : perLine;
  const rest = wrap(chars.slice(cut), perLine, lines - 1);
  return rest && [chars.slice(0, cut).join(''), ...rest];
}

/**
 * The lines to draw, at most `lines`, each at most `charsPerLine` characters.
 * A same-name join's " (2)" is never cut: it tells the two players apart.
 */
export function fitName(name: string, charsPerLine: number, lines: number): string[] {
  const text = name.trim().replace(/\s+/g, ' ');
  const whole = wrap(characters(text), charsPerLine, lines);
  if (whole) return whole;

  const match = /^(.*\S)( \(\d+\))$/.exec(text);
  const suffix = match ? match[2] : '';
  let rest = characters(match ? match[1] : text);
  const result: string[] = [];
  while (result.length < lines - 1) {
    result.push(rest.slice(0, charsPerLine).join('').trimEnd());
    rest = rest.slice(charsPerLine);
    if (rest[0] === ' ') rest = rest.slice(1);
  }
  const room = charsPerLine - suffix.length - 1;
  const last =
    room >= 0
      ? `${rest.slice(0, room).join('').trimEnd()}…${suffix}`
      : suffix.trim().slice(0, charsPerLine);
  return [...result, last];
}
