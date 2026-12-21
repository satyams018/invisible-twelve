import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FULL_MASK, maskLetters } from '../core/worlds.js';
import { findBeamByEnds } from '../core/beams.js';
import {
  createContext,
  newGame,
  fire,
  undo,
  rewindTo,
  status,
  firstLosingTurn,
  minimalConflict,
  encodeTranscript,
  decodeTranscript,
  ContradictionError,
  machineQuestion,
  solverFor,
} from '../core/session.js';
import { reading } from '../core/beams.js';

const ctx = createContext();
const beam = (a, b) => findBeamByEnds(ctx.beams, a, b).id;
const A = beam([0, 0, 0], [0, 2, 2]);
const B = beam([0, 0, 1], [1, 0, 0]);
const C = beam([0, 1, 1], [1, 1, 0]);

function play(levelId, beamIds) {
  return beamIds.reduce((g, id) => fire(ctx, g, id), newGame(levelId));
}

test('A, B, C wins the classic case', () => {
  const g = play('classic', [A, B, C]);
  const s = status(ctx, g);
  assert.equal(s.solved, true);
  assert.equal(s.over, true);
  assert.equal(maskLetters(s.mask), 'D');
  assert.equal(firstLosingTurn(ctx, g), null);
});

test('repeating beam A three times leaves ambiguity and loses on the second shot', () => {
  const g = play('classic', [A, A, A]);
  const s = status(ctx, g);
  assert.equal(s.solved, false);
  assert.ok(s.count > 1);
  assert.equal(s.over, true);
  assert.deepEqual(firstLosingTurn(ctx, g), { turn: 1, reason: 'lost-control' });
});

test('undo and rewind restore earlier states exactly', () => {
  const g = play('classic', [A, B]);
  assert.equal(status(ctx, undo(undo(g))).mask, FULL_MASK);
  assert.deepEqual(rewindTo(g, 1).history, g.history.slice(0, 1));
  // After rewinding, the recommended move is recomputed from the earlier state.
  assert.equal(status(ctx, rewindTo(g, 1)).canForce, true);
});

test('the two-shot case is lost before the first shot', () => {
  const g = play('two', [A, B]);
  assert.deepEqual(firstLosingTurn(ctx, g), { turn: -1, reason: 'unwinnable-from-start' });
  assert.equal(status(ctx, g).solved, false);
});

test('shots are refused once the budget is spent or the beam is not allowed', () => {
  const g = play('classic', [A, A, A]);
  assert.throws(() => fire(ctx, g, B), /No shots left/);
  const shortBeam = B; // length 2: not allowed in the "long" case
  assert.throws(() => fire(ctx, newGame('long'), shortBeam), /not allowed/);
  assert.throws(() => newGame('nope'), /Unknown case/);
});

test('an impossible manual answer is rejected with the smallest conflicting subset', () => {
  let g = newGame('classic', 'reverse');
  g = fire(ctx, g, A, 3); // only A and B read 3
  assert.throws(
    () => fire(ctx, g, B, 2), // A and B both read 0 on beam B
    (err) => err instanceof ContradictionError && err.conflict.join() === '0,1',
  );
  // A single impossible reading conflicts on its own.
  assert.throws(
    () => fire(ctx, newGame('classic', 'reverse'), A, 2),
    (err) => err instanceof ContradictionError && err.conflict.join() === '0',
  );
  assert.throws(() => fire(ctx, newGame('classic', 'reverse'), A, 7), /0 to 3/);
});

test('minimalConflict prefers the smallest subset', () => {
  const history = [
    { beamId: C, reading: 1 }, // A C H K
    { beamId: A, reading: 3 }, // A B
    { beamId: B, reading: 1 }, // F H I K
  ];
  // Every pair except (A=3, B=1) still has a world in common.
  assert.deepEqual(minimalConflict(ctx, history), [1, 2]);
});

test('transcripts round-trip and are recomputed, not trusted', () => {
  const g = play('classic', [A, B, C]);
  const text = encodeTranscript(ctx, g);
  assert.equal(text, 'v1;classic;play;000-011-022:1,001-100:0,011-110:0');
  const back = decodeTranscript(ctx, text);
  assert.deepEqual(back.history, g.history);
  assert.equal(status(ctx, back).mask, status(ctx, g).mask);
});

test('machineQuestion asks best beams that identify any held card within budget, then stops', () => {
  const solver = solverFor(ctx, 'classic');
  assert.ok(solver.bestBeams(FULL_MASK).includes(machineQuestion(ctx, newGame('classic', 'reverse'))));
  for (const held of ctx.worlds) {
    let g = newGame('classic', 'reverse');
    for (let q = machineQuestion(ctx, g); q !== null; q = machineQuestion(ctx, g)) {
      g = fire(ctx, g, q, reading(held, ctx.beams[q]));
    }
    assert.ok(status(ctx, g).solved, `card ${held.letter} was not identified`);
    assert.equal(maskLetters(status(ctx, g).mask), held.letter);
  }
});

test('tampered or malformed transcripts are rejected', () => {
  const bad = [
    'v2;classic;play;',
    'v1;nope;play;',
    'v1;classic;cheat;',
    'v1;classic;play;000-111:1', // not a beam (axis pair would be 000-001; this is not maximal)
    'v1;classic;play;000-011-022:3,001-100:2', // contradictory readings
    'v1;classic;play;000-011-022:9',
    'v1;classic;play;000-011-022:1,000-011-022:1,000-011-022:1,000-011-022:1', // over budget
    'v1;classic;play;;extra',
    'x'.repeat(1000),
  ];
  for (const t of bad) assert.throws(() => decodeTranscript(ctx, t), t.slice(0, 40));
  assert.deepEqual(decodeTranscript(ctx, 'v1;classic;play;').history, []);
});
