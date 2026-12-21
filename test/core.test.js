import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  generateWorlds,
  axisReadings,
  compareWorlds,
  parseHeightKey,
  FULL_MASK,
  popcount,
  maskLetters,
} from '../core/worlds.js';
import { generateBeams, reading, findBeamByEnds, directions } from '../core/beams.js';

const worlds = generateWorlds();
const beams = generateBeams();

// Independent expected fixture, written by hand from the design notes.
const FIXTURE = [
  ['A', '012/120/201', 3, 0, 1],
  ['B', '012/201/120', 3, 0, 2],
  ['C', '021/102/210', 1, 0, 1],
  ['D', '021/210/102', 1, 0, 0],
  ['E', '102/021/210', 1, 2, 0],
  ['F', '102/210/021', 1, 1, 0],
  ['G', '120/012/201', 0, 2, 0],
  ['H', '120/201/012', 0, 1, 1],
  ['I', '201/012/120', 0, 1, 0],
  ['J', '201/120/012', 0, 0, 0],
  ['K', '210/021/102', 1, 1, 1],
  ['L', '210/102/021', 1, 0, 2],
];

const BEAM_A = findBeamByEnds(beams, [0, 0, 0], [0, 2, 2]);
const BEAM_B = findBeamByEnds(beams, [0, 0, 1], [1, 0, 0]);
const BEAM_C = findBeamByEnds(beams, [0, 1, 1], [1, 1, 0]);

test('there are exactly twelve worlds, in fixture order', () => {
  assert.equal(worlds.length, 12);
  assert.deepEqual(
    worlds.map((w) => [w.letter, w.key]),
    FIXTURE.map(([l, k]) => [l, k]),
  );
});

test('every world has nine beads and all 27 axis readings equal 1', () => {
  for (const w of worlds) {
    assert.equal(w.cells.length, 9);
    const r = axisReadings(w);
    for (const axis of ['x', 'y', 'z']) {
      assert.equal(r[axis].length, 9);
      assert.ok(r[axis].every((v) => v === 1), `${w.letter} axis ${axis}`);
    }
  }
});

test('worlds A and B share three beads and differ in six', () => {
  const { onlyA, onlyB, shared } = compareWorlds(worlds[0], worlds[1]);
  assert.equal(shared.length, 3);
  assert.equal(onlyA.length, 6);
  assert.equal(onlyB.length, 6);
});

test('there are 10 canonical diagonal directions (6 face, 4 space) and 82 beams', () => {
  assert.equal(directions().length, 10);
  assert.equal(beams.length, 82);
  const lengths = beams.reduce((acc, b) => ({ ...acc, [b.length]: (acc[b.length] ?? 0) + 1 }), {});
  assert.deepEqual(lengths, { 2: 60, 3: 22 });
  assert.equal(new Set(beams.map((b) => b.key)).size, 82);
});

test('every beam is a straight, maximal line of adjacent cells', () => {
  const inside = (p) => p.every((v) => v >= 0 && v <= 2);
  for (const b of beams) {
    const d = b.cells[1].map((v, i) => v - b.cells[0][i]);
    assert.ok(d.filter((v) => v !== 0).length >= 2, b.key);
    b.cells.forEach((c, i) => {
      if (i) assert.deepEqual(c, b.cells[i - 1].map((v, k) => v + d[k]));
    });
    assert.ok(!inside(b.cells[0].map((v, k) => v - d[k])), `${b.key} extends backwards`);
    assert.ok(!inside(b.cells.at(-1).map((v, k) => v + d[k])), `${b.key} extends forwards`);
  }
});

test('the three fixture beams reproduce every signature', () => {
  assert.ok(BEAM_A && BEAM_B && BEAM_C);
  for (const [letter, , a, b, c] of FIXTURE) {
    const w = worlds.find((x) => x.letter === letter);
    assert.deepEqual([reading(w, BEAM_A), reading(w, BEAM_B), reading(w, BEAM_C)], [a, b, c], letter);
  }
  const sigs = FIXTURE.map(([, , a, b, c]) => `${a}${b}${c}`);
  assert.equal(new Set(sigs).size, 12);
});

test('no pair of beams fixed in advance separates all twelve worlds', () => {
  let pairs = 0;
  for (let i = 0; i < beams.length; i++) {
    for (let j = i + 1; j < beams.length; j++) {
      pairs++;
      const sigs = new Set(worlds.map((w) => `${reading(w, beams[i])},${reading(w, beams[j])}`));
      assert.ok(sigs.size < 12, `${beams[i].key} + ${beams[j].key}`);
    }
  }
  assert.equal(pairs, 3321);
});

test('height keys are validated', () => {
  assert.deepEqual(parseHeightKey('012/120/201'), [[0, 1, 2], [1, 2, 0], [2, 0, 1]]);
  for (const bad of ['', '012/120', '013/120/201', 'abc/def/ghi', null]) {
    assert.throws(() => parseHeightKey(bad));
  }
});

test('mask helpers', () => {
  assert.equal(popcount(FULL_MASK), 12);
  assert.equal(maskLetters(0b1011), 'ABD');
});
