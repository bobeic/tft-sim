/**
 * The combat board: 8 rows by 7 columns of pointy-top hexes, rows 0-3 for side 0 and 4-7 for side 1.
 * Odd rows are shifted half a hex to the right ("odd-r" offset), like the in-game board.
 */

export const ROWS = 8;
export const COLS = 7;

interface Cube {
  x: number;
  y: number;
  z: number;
}

function toCube(r: number, c: number): Cube {
  const x = c - (r - (r & 1)) / 2;
  const z = r;
  return { x, y: -x - z, z };
}

/** Number of hex steps between two cells. Adjacent cells are 1 apart. */
export function hexDistance(r1: number, c1: number, r2: number, c2: number): number {
  const a = toCube(r1, c1);
  const b = toCube(r2, c2);
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

/** The up to six cells touching (r, c). */
export function neighbours(r: number, c: number): [number, number][] {
  const odd = r & 1;
  const deltas: [number, number][] = odd
    ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]]
    : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
  return deltas.map(([dr, dc]) => [r + dr, c + dc] as [number, number]).filter(([nr, nc]) => inBounds(nr, nc));
}

/**
 * Board cell for a placement. Each side counts rows from its own front line (0 front, 3 back), and
 * side 1 is mirrored so both front lines meet in the middle.
 */
export function boardCell(team: 0 | 1, row: number, col: number): [number, number] {
  return team === 0 ? [3 - row, col] : [4 + row, COLS - 1 - col];
}
