import { CartelaCard, WinnerTypeId } from '../types/bingo';

export interface WinnerPatternInfo {
  id: WinnerTypeId;
  label: string;
  description: string;
  // 5 rows x 5 cols preview matrix (1 = required, 0 = not required; center [2][2] is FREE)
  previewGrid: number[][];
}

export const WINNER_PATTERNS: WinnerPatternInfo[] = [
  {
    id: '1-pattern',
    label: '1 Pattern (Original)',
    description: 'Complete any single horizontal, vertical, or diagonal line on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0],
      [0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  },
  {
    id: '1-pattern-diamond',
    label: '1 Pattern with Diamond',
    description: 'Complete any line or the diamond shape around the center.',
    previewGrid: [
      [0, 0, 1, 0, 0],
      [0, 1, 0, 1, 0],
      [1, 0, 1, 0, 1],
      [0, 1, 0, 1, 0],
      [0, 0, 1, 0, 0],
    ],
  },
  {
    id: '1-pattern-small-cross',
    label: '1 Pattern with Small Cross',
    description: 'Complete any line or the small cross around the FREE space.',
    previewGrid: [
      [0, 0, 0, 0, 0],
      [0, 0, 1, 0, 0],
      [0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  },
  {
    id: 'enhanced-1-pattern',
    label: 'Enhanced 1 Pattern (Row/Column/Diagonal/SmallCross/MiddleCorner)',
    description: 'Complete any row, column, diagonal, small cross, or 4 corners.',
    previewGrid: [
      [1, 0, 0, 0, 1],
      [0, 0, 1, 0, 0],
      [0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0],
      [1, 0, 0, 0, 1],
    ],
  },
  {
    id: '2-pattern',
    label: '2 Pattern',
    description: 'Complete any two lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 0, 0],
      [1, 1, 0, 0, 0],
      [1, 0, 0, 0, 0],
    ],
  },
  {
    id: '3-pattern',
    label: '3 Pattern',
    description: 'Complete any three lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  },
  {
    id: '4-pattern',
    label: '4 Pattern',
    description: 'Complete any four lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0],
    ],
  },
  {
    id: '5-pattern',
    label: '5 Pattern',
    description: 'Complete any five lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: '6-pattern',
    label: '6 Pattern',
    description: 'Complete any six lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 0, 1],
    ],
  },
  {
    id: '7-pattern',
    label: '7 Pattern',
    description: 'Complete any seven lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 0],
    ],
  },
  {
    id: '8-pattern',
    label: '8 Pattern',
    description: 'Complete any eight lines on the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: 't-pattern',
    label: 'T Pattern',
    description: 'Complete the top row and middle column forming a T.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0],
    ],
  },
  {
    id: 'x-pattern',
    label: 'X Pattern',
    description: 'Complete both main diagonals forming an X.',
    previewGrid: [
      [1, 0, 0, 0, 1],
      [0, 1, 0, 1, 0],
      [0, 0, 1, 0, 0],
      [0, 1, 0, 1, 0],
      [1, 0, 0, 0, 1],
    ],
  },
  {
    id: 'square-pattern',
    label: 'Square Pattern',
    description: 'Complete all outer border squares around the card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: 'full-house',
    label: 'Full House',
    description: 'Mark all 25 squares on the entire card.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: 'c-pattern',
    label: 'C Pattern',
    description: 'Complete top row, left column, and bottom row forming a C.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 0],
      [1, 0, 1, 0, 0],
      [1, 0, 0, 0, 0],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: 'l-pattern',
    label: 'L Pattern',
    description: 'Complete left column and bottom row forming an L.',
    previewGrid: [
      [1, 0, 0, 0, 0],
      [1, 0, 0, 0, 0],
      [1, 0, 1, 0, 0],
      [1, 0, 0, 0, 0],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: 'm-pattern',
    label: 'M Pattern',
    description: 'Complete outer columns and upper diagonals forming an M.',
    previewGrid: [
      [1, 0, 0, 0, 1],
      [1, 1, 0, 1, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
    ],
  },
  {
    id: 'w-pattern',
    label: 'W Pattern',
    description: 'Complete outer columns and lower diagonals forming a W.',
    previewGrid: [
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 1, 0, 1],
      [1, 1, 0, 1, 1],
      [1, 0, 0, 0, 1],
    ],
  },
  {
    id: 'n-pattern',
    label: 'N Pattern',
    description: 'Complete outer columns and main diagonal forming an N.',
    previewGrid: [
      [1, 0, 0, 0, 1],
      [1, 1, 0, 0, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 0, 1, 1],
      [1, 0, 0, 0, 1],
    ],
  },
  {
    id: 'z-pattern',
    label: 'Z Pattern',
    description: 'Complete top row, anti-diagonal, and bottom row forming a Z.',
    previewGrid: [
      [1, 1, 1, 1, 1],
      [0, 0, 0, 1, 0],
      [0, 0, 1, 0, 0],
      [0, 1, 0, 0, 0],
      [1, 1, 1, 1, 1],
    ],
  },
  {
    id: 'new-1-pattern',
    label: 'New 1 Pattern with (Row/Column/Corner/Cross, smallCross, middleCorner)',
    description: 'Complete any row, column, diagonal, corners, or small cross.',
    previewGrid: [
      [1, 0, 1, 0, 1],
      [0, 1, 1, 1, 0],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 1, 0],
      [1, 0, 1, 0, 1],
    ],
  },
];

export function checkCardMatchesWinnerType(
  card: CartelaCard,
  calledSet: Set<number>,
  winnerType: WinnerTypeId
): boolean {
  const isMarked = (row: number, col: number) =>
    (row === 2 && col === 2) || calledSet.has(card.columns[col][row]);

  let completedLines = 0;
  for (let r = 0; r < 5; r++) {
    if ([0, 1, 2, 3, 4].every((c) => isMarked(r, c))) completedLines++;
  }
  for (let c = 0; c < 5; c++) {
    if ([0, 1, 2, 3, 4].every((r) => isMarked(r, c))) completedLines++;
  }
  const diag1 = [0, 1, 2, 3, 4].every((i) => isMarked(i, i));
  const diag2 = [0, 1, 2, 3, 4].every((i) => isMarked(i, 4 - i));
  if (diag1) completedLines++;
  if (diag2) completedLines++;

  const smallCross =
    isMarked(1, 2) && isMarked(2, 1) && isMarked(2, 3) && isMarked(3, 2);
  const fourCorners =
    isMarked(0, 0) && isMarked(0, 4) && isMarked(4, 0) && isMarked(4, 4);
  const diamond =
    isMarked(0, 2) &&
    isMarked(1, 1) &&
    isMarked(1, 3) &&
    isMarked(2, 0) &&
    isMarked(2, 4) &&
    isMarked(3, 1) &&
    isMarked(3, 3) &&
    isMarked(4, 2);

  switch (winnerType) {
    case '1-pattern':
      return completedLines >= 1;
    case '1-pattern-diamond':
      return completedLines >= 1 || diamond;
    case '1-pattern-small-cross':
      return completedLines >= 1 || smallCross;
    case 'enhanced-1-pattern':
    case 'new-1-pattern':
      return completedLines >= 1 || smallCross || fourCorners;
    case '2-pattern':
      return completedLines >= 2;
    case '3-pattern':
      return completedLines >= 3;
    case '4-pattern':
      return completedLines >= 4;
    case '5-pattern':
      return completedLines >= 5;
    case '6-pattern':
      return completedLines >= 6;
    case '7-pattern':
      return completedLines >= 7;
    case '8-pattern':
      return completedLines >= 8;
    case 'x-pattern':
      return diag1 && diag2;
    case 'full-house':
      return Array.from({ length: 5 }, (_, r) =>
        Array.from({ length: 5 }, (__, c) => isMarked(r, c))
      )
        .flat()
        .every(Boolean);
    default: {
      const pattern = WINNER_PATTERNS.find((p) => p.id === winnerType);
      if (!pattern) return completedLines >= 1;
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          if (pattern.previewGrid[r][c] === 1 && !isMarked(r, c)) {
            return false;
          }
        }
      }
      return true;
    }
  }
}
