// The hidden objects ("worlds").
//
// A 3x3x3 cube holds nine beads. Every axis-aligned line through the cube
// (9 along each of x, y and z) reads exactly one bead. That means: for each
// column (x, y) there is exactly one height z, and each row and column of the
// height map must be a permutation of 0..2 -- a 3x3 Latin square. There are
// exactly 12 of them, and the 27 axis readings cannot tell them apart.

export const N = 3;
export const LETTERS = 'ABCDEFGHIJKL';
export const FULL_MASK = (1 << 12) - 1;

/** Linear index of a cell, used for fast occupancy lookups. */
export function cellIndex(x, y, z) {
  return x * N * N + y * N + z;
}

function permutations(items) {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  );
}

/** "012/120/201": one group per x, digits along increasing y, each digit is z. */
export function heightKey(heights) {
  return heights.map((row) => row.join('')).join('/');
}

export function parseHeightKey(key) {
  if (typeof key !== 'string' || !/^[0-2]{3}\/[0-2]{3}\/[0-2]{3}$/.test(key)) {
    throw new Error(`Invalid height key: ${key}`);
  }
  return key.split('/').map((row) => [...row].map(Number));
}

function makeWorld(heights, index) {
  const cells = [];
  const occupied = new Set();
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      const z = heights[x][y];
      cells.push([x, y, z]);
      occupied.add(cellIndex(x, y, z));
    }
  }
  return { index, letter: LETTERS[index], key: heightKey(heights), heights, cells, occupied };
}

/**
 * Enumerate every arrangement consistent with the 27 axis readings.
 * Rows come from the 6 permutations; columns are checked afterwards.
 * Sorted by key so letters are stable and match the README fixture.
 */
export function generateWorlds() {
  const rows = permutations([0, 1, 2]);
  const found = [];
  for (const a of rows) {
    for (const b of rows) {
      for (const c of rows) {
        const heights = [a, b, c];
        const columnsOk = [0, 1, 2].every((y) => new Set(heights.map((r) => r[y])).size === N);
        if (columnsOk) found.push(heights);
      }
    }
  }
  found.sort((p, q) => heightKey(p).localeCompare(heightKey(q)));
  return found.map(makeWorld);
}

/** The 27 axis-aligned readings of a world, grouped by axis. All of them are 1. */
export function axisReadings(world) {
  const count = (pred) => world.cells.filter(pred).length;
  const result = { x: [], y: [], z: [] };
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      result.z.push(count(([x, y]) => x === a && y === b));
      result.y.push(count(([x, , z]) => x === a && z === b));
      result.x.push(count(([, y, z]) => y === a && z === b));
    }
  }
  return result;
}

/** Cells occupied in one world but not the other, plus the shared ones. */
export function compareWorlds(a, b) {
  const onlyA = a.cells.filter(([x, y, z]) => !b.occupied.has(cellIndex(x, y, z)));
  const onlyB = b.cells.filter(([x, y, z]) => !a.occupied.has(cellIndex(x, y, z)));
  const shared = a.cells.filter(([x, y, z]) => b.occupied.has(cellIndex(x, y, z)));
  return { onlyA, onlyB, shared };
}

// --- 12-bit set helpers -----------------------------------------------------

export function popcount(mask) {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

export function maskMembers(mask) {
  const out = [];
  for (let i = 0; i < 12; i++) if (mask & (1 << i)) out.push(i);
  return out;
}

export function maskLetters(mask) {
  return maskMembers(mask)
    .map((i) => LETTERS[i])
    .join('');
}
