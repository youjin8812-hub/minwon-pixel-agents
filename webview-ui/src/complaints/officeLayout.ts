// Dedicated, self-contained pixel-office scene for the complaint-drafting
// feature. It renders a complete office immediately: four workstations on the
// left and a small lounge on the right.

import type { ColorValue } from '../components/ui/types.js';
import type { OfficeLayout, PlacedFurniture, TileType as TileTypeVal } from '../office/types.js';
import { TileType } from '../office/types.js';

export const COMPLAINT_OFFICE_COLS = 18;
export const COMPLAINT_OFFICE_ROWS = 12;

export const COMPLAINT_SEAT_UIDS = [
  'complaint-seat-classifier',
  'complaint-seat-retriever',
  'complaint-seat-drafter',
  'complaint-seat-reviewer',
] as const;

export type ComplaintSeatUid = (typeof COMPLAINT_SEAT_UIDS)[number];

const FLOOR_COLOR: ColorValue = { h: 205, s: 12, b: 18, c: 0 };
const CARPET_COLOR: ColorValue = { h: 355, s: 42, b: -6, c: 8 };
const WALL_COLOR: ColorValue = { h: 228, s: 18, b: 2, c: 0 };

const WORKSTATIONS: ReadonlyArray<{
  key: string;
  deskCol: number;
  deskRow: number;
  chairCol: number;
  chairRow: number;
  seatId: ComplaintSeatUid;
  pcCol: number;
  pcRow: number;
}> = [
  {
    key: 'classifier',
    deskCol: 1,
    deskRow: 1,
    chairCol: 2,
    chairRow: 3,
    seatId: 'complaint-seat-classifier',
    pcCol: 2,
    pcRow: 1,
  },
  {
    key: 'retriever',
    deskCol: 5,
    deskRow: 1,
    chairCol: 6,
    chairRow: 3,
    seatId: 'complaint-seat-retriever',
    pcCol: 6,
    pcRow: 1,
  },
  {
    key: 'drafter',
    deskCol: 1,
    deskRow: 6,
    chairCol: 2,
    chairRow: 8,
    seatId: 'complaint-seat-drafter',
    pcCol: 2,
    pcRow: 6,
  },
  {
    key: 'reviewer',
    deskCol: 5,
    deskRow: 6,
    chairCol: 6,
    chairRow: 8,
    seatId: 'complaint-seat-reviewer',
    pcCol: 6,
    pcRow: 6,
  },
];

function buildWorkstations(): PlacedFurniture[] {
  return WORKSTATIONS.flatMap((station): PlacedFurniture[] => [
    {
      uid: `complaint-desk-${station.key}`,
      type: 'DESK_FRONT',
      col: station.deskCol,
      row: station.deskRow,
    },
    {
      uid: `complaint-pc-${station.key}`,
      type: 'PC_FRONT_OFF',
      col: station.pcCol,
      row: station.pcRow,
    },
    {
      uid: station.seatId,
      type: 'WOODEN_CHAIR_BACK',
      col: station.chairCol,
      row: station.chairRow,
    },
  ]);
}

function buildLounge(): PlacedFurniture[] {
  return [
    { uid: 'complaint-lounge-sofa', type: 'SOFA_FRONT', col: 12, row: 6 },
    { uid: 'complaint-lounge-table', type: 'COFFEE_TABLE', col: 12, row: 8 },
    { uid: 'complaint-lounge-plant-large', type: 'LARGE_PLANT', col: 15, row: 1 },
    { uid: 'complaint-lounge-plant-small', type: 'PLANT', col: 16, row: 7 },
    { uid: 'complaint-whiteboard', type: 'WHITEBOARD', col: 10, row: 1 },
    { uid: 'complaint-bookshelf', type: 'BOOKSHELF', col: 14, row: 9 },
  ];
}

export function createComplaintOfficeLayout(): OfficeLayout {
  const tiles: TileTypeVal[] = [];
  const tileColors: Array<ColorValue | null> = [];

  for (let r = 0; r < COMPLAINT_OFFICE_ROWS; r += 1) {
    for (let c = 0; c < COMPLAINT_OFFICE_COLS; c += 1) {
      const isWall =
        r === 0 || r === COMPLAINT_OFFICE_ROWS - 1 || c === 0 || c === COMPLAINT_OFFICE_COLS - 1;
      const isCarpet = c >= 11 && c <= 15 && r >= 6 && r <= 9;
      const tile = isWall ? TileType.WALL : isCarpet ? TileType.FLOOR_3 : TileType.FLOOR_1;
      tiles.push(tile);
      tileColors.push(isWall ? WALL_COLOR : isCarpet ? CARPET_COLOR : FLOOR_COLOR);
    }
  }

  return {
    version: 1,
    cols: COMPLAINT_OFFICE_COLS,
    rows: COMPLAINT_OFFICE_ROWS,
    tiles,
    tileColors,
    furniture: [...buildWorkstations(), ...buildLounge()],
  };
}
