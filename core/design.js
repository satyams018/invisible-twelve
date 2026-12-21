// Experiment design: beams chosen in advance, with no chance to adapt.
//
// A fixed set of beams gives every world a signature (its tuple of readings).
// The set identifies the object only if all 12 signatures differ. Comparing
// this with adaptive play is the point: no fixed pair works, about 1 in 44
// fixed triples does, and adaptive play needs three beams whatever happens.

import { reading } from './beams.js';

/** Worlds grouped by identical signature, largest groups first. */
export function signatureGroups(ctx, beamIds) {
  const groups = new Map();
  for (const w of ctx.worlds) {
    const sig = beamIds.map((id) => reading(w, ctx.beams[id])).join('');
    groups.set(sig, [...(groups.get(sig) ?? []), w.index]);
  }
  return [...groups]
    .map(([signature, worlds]) => ({ signature, worlds }))
    .sort((a, b) => b.worlds.length - a.worlds.length || a.signature.localeCompare(b.signature));
}

export function separatesAll(ctx, beamIds) {
  return signatureGroups(ctx, beamIds).length === ctx.worlds.length;
}

/** How many k-subsets of the given beams separate all worlds. Exhaustive; k <= 3. */
export function countSeparatingSets(ctx, beamIds, k) {
  if (!Number.isInteger(k) || k < 1 || k > 3) throw new Error('k must be 1, 2 or 3');
  // Per-beam reading of every world, so the inner loop is just arithmetic.
  const table = beamIds.map((id) => ctx.worlds.map((w) => reading(w, ctx.beams[id])));
  const n = beamIds.length;
  let total = 0;
  let separating = 0;
  const check = (rows) => {
    total++;
    const seen = new Set();
    for (let w = 0; w < ctx.worlds.length; w++) seen.add(rows.reduce((acc, r) => acc * 4 + r[w], 0));
    if (seen.size === ctx.worlds.length) separating++;
  };
  for (let i = 0; i < n; i++) {
    if (k === 1) check([table[i]]);
    for (let j = i + 1; k >= 2 && j < n; j++) {
      if (k === 2) check([table[i], table[j]]);
      for (let l = j + 1; k === 3 && l < n; l++) check([table[i], table[j], table[l]]);
    }
  }
  return { total, separating };
}
