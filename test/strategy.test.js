import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FULL_MASK, popcount, maskLetters } from '../core/worlds.js';
import { findBeamByEnds } from '../core/beams.js';
import { createSolver, entropyTrap, reachableSets, splitEntropy } from '../core/strategy.js';
import { LEVELS } from '../core/levels.js';
import { createContext, solverFor } from '../core/session.js';

const ctx = createContext();
const solver = createSolver(ctx);
const beam = (a, b) => findBeamByEnds(ctx.beams, a, b).id;
const A = beam([0, 0, 0], [0, 2, 2]);
const B = beam([0, 0, 1], [1, 0, 0]);
const C = beam([0, 1, 1], [1, 1, 0]);

test('three beams are necessary and sufficient against the adversary', () => {
  assert.equal(solver.depth(FULL_MASK), 3);
});

test('independently: after any first beam, some answer leaves a set no single beam resolves', () => {
  for (const first of solver.allowed) {
    const groups = [...solver.split(FULL_MASK, first).values()];
    const stuck = groups.some(
      (g) =>
        popcount(g) > 1 &&
        !solver.allowed.some((second) =>
          [...solver.split(g, second).values()].every((h) => popcount(h) === 1),
        ),
    );
    assert.ok(stuck, `beam ${ctx.beams[first].key} would allow a two-shot win`);
  }
});

test('the guided route A, B, C gets replies 1, 0, 0 and ends at world D', () => {
  let mask = FULL_MASK;
  const replies = [];
  for (const id of [A, B, C]) {
    const r = solver.reply(mask, id);
    replies.push(r);
    mask &= ctx.masks[id].get(r);
    if (id === B) assert.equal(maskLetters(mask), 'CDL');
  }
  assert.deepEqual(replies, [1, 0, 0]);
  assert.equal(maskLetters(mask), 'D');
});

test('the adversary never gives an answer with no world behind it (all reachable states)', () => {
  const seen = new Set();
  const stack = [FULL_MASK];
  while (stack.length) {
    const mask = stack.pop();
    if (seen.has(mask) || popcount(mask) <= 1) continue;
    seen.add(mask);
    for (const id of solver.allowed) {
      const r = solver.reply(mask, id);
      const next = mask & ctx.masks[id].get(r);
      assert.ok(next !== 0);
      // The adversary picks a group that is at least as hard as any other.
      const hardest = Math.max(...[...solver.split(mask, id).values()].map(solver.depth));
      assert.equal(solver.depth(next), hardest);
      stack.push(next);
    }
  }
  assert.ok(seen.size > 50);
});

test('every recommended beam actually wins within the computed depth', () => {
  function wins(mask, shots) {
    if (popcount(mask) === 1) return true;
    if (shots === 0) return false;
    const best = solver.bestBeams(mask);
    return best.length > 0 && [...solver.split(mask, best[0]).values()].every((g) => wins(g, shots - 1));
  }
  assert.ok(wins(FULL_MASK, 3));
  assert.ok(!wins(FULL_MASK, 2));
});

test('evaluate charges a non-splitting beam as a wasted shot', () => {
  const single = 1 << 3;
  const pair = (1 << 0) | (1 << 1); // A and B both read 3 on beam A
  const ev = solver.evaluate(pair, A);
  assert.equal(ev.splits, false);
  assert.equal(ev.cost, 1 + solver.depth(pair));
  assert.equal(solver.depth(single), 0);
  assert.throws(() => solver.depth(0));
});

test('separatingBeam finds a beam that splits A and B', () => {
  const id = solver.separatingBeam(0, 1);
  assert.notEqual(id, null);
  assert.equal(solver.split(0b11, id).size, 2);
});

test('each case has the minimum beam count its blurb promises', () => {
  const expected = { classic: 3, corners: 3, long: 4, two: 3 };
  for (const level of LEVELS) {
    assert.equal(solverFor(ctx, level.id).depth(FULL_MASK), expected[level.id], level.id);
  }
  assert.ok(solverFor(ctx, 'two').depth(FULL_MASK) > 2, 'two-shot case must be unwinnable');
});

test('deliberate damage: a wasted beam is charged, so a losing strategy is detected', () => {
  // After beam A reads 1, six worlds remain. Firing A again cannot split them.
  const mask = FULL_MASK & ctx.masks[A].get(1);
  const wasted = solver.evaluate(mask, A);
  assert.equal(wasted.splits, false);
  assert.ok(wasted.cost > solver.depth(mask));
  assert.ok(!solver.bestBeams(mask).includes(A));
});

test('78 of the 82 first beams keep a three-shot win; 4 already lose', () => {
  const costs = solver.allowed.map((id) => solver.evaluate(FULL_MASK, id).cost);
  assert.equal(costs.filter((c) => c === 3).length, 78);
  assert.equal(costs.filter((c) => c === 4).length, 4);
});

test('the guided second step is an entropy trap: 14 of the 50 most even splits lose', () => {
  const mask = FULL_MASK & ctx.masks[A].get(1);
  assert.equal(maskLetters(mask), 'CDEFKL');
  const { bits, ties, losing } = entropyTrap(solver, mask);
  assert.equal(ties.length, 50);
  assert.equal(losing.length, 14);
  assert.ok(Math.abs(bits - splitEntropy([3, 2, 1])) < 1e-12);
  for (const id of ties) {
    const sizes = [...solver.split(mask, id).values()].map(popcount).sort();
    assert.deepEqual(sizes, [1, 2, 3], ctx.beams[id].key);
  }
  // Same sizes, same information: only the depth of the groups tells them apart.
  for (const id of losing) assert.ok(solver.evaluate(mask, id).cost > solver.depth(mask));
  assert.ok(!losing.includes(B), 'the guided beam is one that still wins');
});

test('in 6 of the 842 unsolved reachable states, some max-entropy beam loses', () => {
  const states = reachableSets(solver, FULL_MASK);
  assert.equal(states.length, 842);
  assert.equal(states.filter((m) => entropyTrap(solver, m).losing.length > 0).length, 6);
  assert.equal(entropyTrap(solver, FULL_MASK).losing.length, 0, 'no max-entropy first beam loses');
});
