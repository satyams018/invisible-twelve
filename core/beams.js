// Diagonal measuring beams.
//
// A beam is a maximal straight line of grid cells through the cube whose
// direction has at least two nonzero components (axis lines are already
// known). Its reading is how many occupied cell centres it passes through.
// This is a toy scanner with exact counts, not a model of real attenuation.

import { N, cellIndex } from './worlds.js';

const inside = (p) => p.every((v) => v >= 0 && v < N);

/** Canonical directions: components in {-1,0,1}, >=2 nonzero, first nonzero positive. */
export function directions() {
  const dirs = [];
  for (const a of [-1, 0, 1]) {
    for (const b of [-1, 0, 1]) {
      for (const c of [-1, 0, 1]) {
        const d = [a, b, c];
        const nonzero = d.filter((v) => v !== 0);
        if (nonzero.length >= 2 && nonzero[0] > 0) dirs.push(d);
      }
    }
  }
  return dirs;
}

export function cellsKey(cells) {
  return cells.map((c) => c.join('')).join('-');
}

/** Face diagonal (lies in one plane x/y/z = const) or space diagonal. */
function kindOf(cells) {
  const fixedAxis = [0, 1, 2].some((i) => cells.every((c) => c[i] === cells[0][i]));
  return fixedAxis ? 'face' : 'space';
}

/**
 * All 82 beams, in a stable order (by cell sequence) so ids survive reloads.
 * Each beam starts at a cell whose predecessor lies outside the cube.
 */
export function generateBeams() {
  const byKey = new Map();
  for (const d of directions()) {
    for (let x = 0; x < N; x++) {
      for (let y = 0; y < N; y++) {
        for (let z = 0; z < N; z++) {
          const start = [x, y, z];
          if (inside(start.map((v, i) => v - d[i]))) continue;
          const cells = [];
          for (let p = start; inside(p); p = p.map((v, i) => v + d[i])) cells.push(p);
          if (cells.length >= 2) byKey.set(cellsKey(cells), cells);
        }
      }
    }
  }
  return [...byKey.keys()].sort().map((key, id) => {
    const cells = byKey.get(key);
    return {
      id,
      key,
      cells,
      indices: cells.map(([x, y, z]) => cellIndex(x, y, z)),
      length: cells.length,
      kind: kindOf(cells),
    };
  });
}

/** Number of beads the beam passes through in a world. */
export function reading(world, beam) {
  let n = 0;
  for (const i of beam.indices) if (world.occupied.has(i)) n++;
  return n;
}

/**
 * For every beam: reading -> 12-bit mask of the worlds that give that reading.
 * Observing a reading intersects the current mask with one of these.
 */
export function readingMasks(worlds, beams) {
  return beams.map((beam) => {
    const masks = new Map();
    for (const w of worlds) {
      const r = reading(w, beam);
      masks.set(r, (masks.get(r) ?? 0) | (1 << w.index));
    }
    return masks;
  });
}

/** Find a beam from its two endpoint cells, in either order. */
export function findBeamByEnds(beams, a, b) {
  const same = (p, q) => p.every((v, i) => v === q[i]);
  return (
    beams.find((beam) => {
      const first = beam.cells[0];
      const last = beam.cells[beam.cells.length - 1];
      return (same(first, a) && same(last, b)) || (same(first, b) && same(last, a));
    }) ?? null
  );
}

export function beamLabel(beam) {
  const fmt = (c) => `(${c.join(',')})`;
  return `${fmt(beam.cells[0])} → ${fmt(beam.cells[beam.cells.length - 1])}`;
}
