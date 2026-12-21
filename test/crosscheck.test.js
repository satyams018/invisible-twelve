// The game and the independent verifier must agree on every world, every
// beam and every one of the 984 readings. Compared as sets, not by order.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { generateWorlds } from '../core/worlds.js';
import { generateBeams, reading } from '../core/beams.js';
import { bruteForceWorlds, pairwiseBeams, checkTranscript, runChecks } from '../verify/independent.mjs';

const game = { worlds: generateWorlds(), beams: generateBeams() };
const indep = { worlds: bruteForceWorlds(), beams: pairwiseBeams() };

test('both generators produce the same 12 worlds', () => {
  assert.deepEqual(new Set(game.worlds.map((w) => w.key)), new Set(indep.worlds.map((w) => w.name)));
});

test('both generators produce the same 82 beams', () => {
  const norm = (k) => {
    const rev = k.split('-').reverse().join('-');
    return k < rev ? k : rev;
  };
  assert.deepEqual(new Set(game.beams.map((b) => norm(b.key))), new Set(indep.beams));
});

test('all 984 readings agree', () => {
  let compared = 0;
  for (const gw of game.worlds) {
    const iw = indep.worlds.find((w) => w.name === gw.key);
    for (const gb of game.beams) {
      const expected = gb.cells.filter((c) => iw.cells.has(c.join(''))).length;
      assert.equal(reading(gw, gb), expected, `${gw.letter} ${gb.key}`);
      compared++;
    }
  }
  assert.equal(compared, 984);
});

test('every independent check passes', () => {
  for (const r of runChecks().results) assert.ok(r.pass, `${r.name} ${r.detail}`);
});

test('the verifier catches an edited transcript', () => {
  const honest = checkTranscript(indep.worlds, indep.beams, 'v1;classic;play;000-011-022:1,001-100:0,011-110:0');
  assert.equal(honest.ok, true);
  assert.equal(honest.survivors, 'D');
  const edited = checkTranscript(indep.worlds, indep.beams, 'v1;classic;play;000-011-022:3,001-100:2');
  assert.equal(edited.ok, false);
});
