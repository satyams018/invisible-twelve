// Minimax over sets of worlds.
//
// A state is the 12-bit mask of worlds that still fit every reading.
// depth(S) is the fewest extra beams that identify the object even when the
// answers are chosen by an adversary that only ever gives legal answers:
//
//   depth(S) = 0                       if |S| = 1
//   depth(S) = min over splitting beams of 1 + max(depth(group))
//
// Only beams that split S into >= 2 nonempty groups are considered, so every
// recursive call is on a strictly smaller set and the recursion terminates.

import { popcount } from './worlds.js';

export function createSolver(ctx, allowedBeamIds) {
  const allowed = allowedBeamIds ?? ctx.beams.map((b) => b.id);
  const memo = new Map();

  /** Nonempty groups that beam produces from mask, as reading -> mask. */
  function split(mask, beamId) {
    const groups = new Map();
    for (const [r, m] of ctx.masks[beamId]) {
      const g = mask & m;
      if (g) groups.set(r, g);
    }
    return groups;
  }

  function depth(mask) {
    if (mask === 0) throw new Error('Inconsistent state: no world fits the readings');
    if ((mask & (mask - 1)) === 0) return 0;
    const cached = memo.get(mask);
    if (cached !== undefined) return cached;
    let best = Infinity;
    for (const id of allowed) {
      const groups = split(mask, id);
      if (groups.size < 2) continue;
      let worst = 0;
      for (const g of groups.values()) {
        worst = Math.max(worst, depth(g));
        if (1 + worst >= best) break; // cannot improve on the best beam so far
      }
      best = Math.min(best, 1 + worst);
    }
    memo.set(mask, best);
    return best;
  }

  /** Worst-case number of beams if `beamId` is fired now and played perfectly after. */
  function evaluate(mask, beamId) {
    const groups = [...split(mask, beamId)].map(([reading, m]) => ({
      reading,
      mask: m,
      size: popcount(m),
      depth: depth(m),
    }));
    groups.sort((a, b) => a.reading - b.reading);
    // A beam that does not split S leaves one group equal to S itself, so the
    // same formula correctly charges it as a wasted shot.
    const cost = 1 + Math.max(...groups.map((g) => g.depth));
    return { beamId, groups, splits: groups.length >= 2, cost };
  }

  /** All allowed beams with the minimum worst-case cost from this state. */
  function bestBeams(mask) {
    if (popcount(mask) <= 1) return [];
    const target = depth(mask);
    return allowed.filter((id) => {
      const groups = split(mask, id);
      if (groups.size < 2) return false;
      return 1 + Math.max(...[...groups.values()].map(depth)) === target;
    });
  }

  /**
   * The adversary's answer: keep the group that is hardest to finish,
   * then the largest one, then the smallest reading. Always legal.
   */
  function reply(mask, beamId) {
    let pick = null;
    for (const [reading, m] of split(mask, beamId)) {
      const cand = { reading, mask: m, depth: depth(m), size: popcount(m) };
      if (
        !pick ||
        cand.depth > pick.depth ||
        (cand.depth === pick.depth && cand.size > pick.size) ||
        (cand.depth === pick.depth && cand.size === pick.size && cand.reading < pick.reading)
      ) {
        pick = cand;
      }
    }
    if (!pick) throw new Error('Inconsistent state: no world fits the readings');
    return pick.reading;
  }

  /** Any allowed beam that gives different readings for worlds i and j. */
  function separatingBeam(i, j) {
    return allowed.find((id) => split((1 << i) | (1 << j), id).size === 2) ?? null;
  }

  return { allowed, split, depth, evaluate, bestBeams, reply, separatingBeam };
}

/**
 * The full strategy as a tree: { beamId, branches: [{ reading, mask, next }] }
 * down to leaves { world }. Used for the printed playbook.
 */
export function strategyTree(solver, mask) {
  if (mask === 0) throw new Error('Inconsistent state: no world fits the readings');
  if ((mask & (mask - 1)) === 0) return { world: Math.log2(mask) };
  const beamId = solver.bestBeams(mask)[0];
  const branches = [...solver.split(mask, beamId)]
    .sort((a, b) => a[0] - b[0])
    .map(([reading, m]) => ({ reading, mask: m, next: strategyTree(solver, m) }));
  return { beamId, branches };
}
