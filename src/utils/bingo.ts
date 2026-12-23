import { CartelaCard } from '../types/bingo';

const RANGES: Array<[number, number]> = [
  [1, 15],   // B
  [16, 30],  // I
  [31, 45],  // N
  [46, 60],  // G
  [61, 75],  // O
];

function pickUniqueRandom(min: number, max: number, count: number): number[] {
  const pool: number[] = [];
  for (let i = min; i <= max; i++) {
    pool.push(i);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export function generateBingoColumns(): [number[], number[], number[], number[], number[]] {
  const cols = RANGES.map(([min, max], colIndex) => {
    const nums = pickUniqueRandom(min, max, 5);
    if (colIndex === 2) {
      nums[2] = 0; // Center FREE space
    }
    return nums;
  });
  return cols as [number[], number[], number[], number[], number[]];
}

export function createSeedCartelas(): CartelaCard[] {
  const now = new Date().toISOString();
  return [1, 2, 3, 4, 5, 6].map((num) => ({
    id: `seed-${num}`,
    cardNumber: num,
    columns: generateBingoColumns(),
    createdAt: now,
  }));
}

export function getBingoLetter(num: number): 'B' | 'I' | 'N' | 'G' | 'O' {
  if (num <= 15) return 'B';
  if (num <= 30) return 'I';
  if (num <= 45) return 'N';
  if (num <= 60) return 'G';
  return 'O';
}
