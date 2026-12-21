import { test } from 'node:test';
import assert from 'node:assert/strict';

import { findBeamByEnds } from '../core/beams.js';
import { signatureGroups, separatesAll, countSeparatingSets } from '../core/design.js';
import {
  createContext,
  newGame,
  fire,
  status,
  counterfactual,
  alternativeReadings,
} from '../core/session.js';
import { maskLetters } from '../core/worlds.js';

const ctx = createContext();
const all = ctx.beams.map((b) => b.id);
const beam = (a, b) => findBeamByEnds(ctx.beams, a, b).id;
const A = beam([0, 0, 0], [0, 2, 2]);
const B = beam([0, 0, 1], [1, 0, 0]);
const C = beam([0, 1, 1], [1, 1, 0]);

test('the fixture triple separates all twelve; any two of its beams do not', () => {
  assert.equal(separatesAll(ctx, [A, B, C]), true);
  for (const pair of [[A, B], [A, C], [B, C]]) assert.equal(separatesAll(ctx, pair), false);
});

test('signature groups partition the worlds, largest first', () => {
  const groups = signatureGroups(ctx, [A]);
  assert.deepEqual(groups.map((g) => [g.signature, g.worlds.length]), [['1', 6], ['0', 4], ['3', 2]]);
  assert.equal(groups.flatMap((g) => g.worlds).length, 12);
  assert.equal(signatureGroups(ctx, []).length, 1);
});

test('separating sets: no single beam, no pair, 1,992 of 88,560 triples', () => {
  assert.deepEqual(countSeparatingSets(ctx, all, 1), { total: 82, separating: 0 });
  assert.deepEqual(countSeparatingSets(ctx, all, 2), { total: 3321, separating: 0 });
  assert.deepEqual(countSeparatingSets(ctx, all, 3), { total: 88560, separating: 1992 });
  assert.throws(() => countSeparatingSets(ctx, all, 4));
});

test('counterfactual: had shot 1 read 3, the same later beams end differently', () => {
  const real = [A, B, C].reduce((g, id) => fire(ctx, g, id), newGame('classic'));
  assert.deepEqual(alternativeReadings(ctx, real, 0), [0, 3]);
  const branch = counterfactual(ctx, real, 0, 3);
  assert.equal(branch.history[0].reading, 3);
  // A and B both read 0 on beam B, so the second shot cannot split them...
  assert.equal(branch.history[1].reading, 0);
  // ...but beam C does (A reads 1, B reads 2). Equal depth and size, so the
  // tie-break takes the smaller reading: the object is A.
  const st = status(ctx, branch);
  assert.equal(st.solved, true);
  assert.equal(maskLetters(st.mask), 'A');
});

test('counterfactual stops early once the object is identified', () => {
  const real = [A, B, C].reduce((g, id) => fire(ctx, g, id), newGame('classic'));
  // Beam B reading 2 after A=1 leaves only E.
  const branch = counterfactual(ctx, real, 1, 2);
  assert.equal(branch.history.length, 2);
  assert.equal(maskLetters(status(ctx, branch).mask), 'E');
});

test('counterfactual rejects impossible answers and missing shots', () => {
  const real = fire(ctx, newGame('classic'), A);
  assert.throws(() => counterfactual(ctx, real, 0, 2), /No arrangement/);
  assert.throws(() => counterfactual(ctx, real, 5, 0), /No such shot/);
});
