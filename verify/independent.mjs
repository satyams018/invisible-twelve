#!/usr/bin/env node
// Independent checker. Imports nothing from core/ on purpose: if the game's
// generator, scanner or solver has a bug, this file should disagree with it.
//
// It deliberately uses different methods:
//   worlds  - brute force over all 3^9 = 19,683 height maps, counting all 27
//             axis lines directly (core/ uses permutations of rows)
//   beams   - every pair of cells that share a diagonal direction, extended
//             to a maximal line (core/ walks from start cells)
//   solver  - plain game-tree search on arrays of letters, no masks or memo
//
// Usage:
//   node verify/independent.mjs                 run every check
//   node verify/independent.mjs "<transcript>"  also check a shared game

import { fileURLToPath } from 'node:url';

const RANGE = [0, 1, 2];
const key = (c) => c.join('');

export function bruteForceWorlds() {
  const found = [];
  for (let n = 0; n < 3 ** 9; n++) {
    const h = [];
    let v = n;
    for (let i = 0; i < 9; i++) {
      h.push(v % 3);
      v = Math.floor(v / 3);
    }
    const cells = new Set();
    RANGE.forEach((x) => RANGE.forEach((y) => cells.add(key([x, y, h[x * 3 + y]]))));
    // All 27 axis-aligned lines must contain exactly one bead.
    let ok = true;
    for (const a of RANGE) {
      for (const b of RANGE) {
        const lines = [
          RANGE.map((t) => key([a, b, t])),
          RANGE.map((t) => key([a, t, b])),
          RANGE.map((t) => key([t, a, b])),
        ];
        for (const line of lines) if (line.filter((c) => cells.has(c)).length !== 1) ok = false;
      }
    }
    if (ok) {
      const name = RANGE.map((x) => RANGE.map((y) => h[x * 3 + y]).join('')).join('/');
      found.push({ name, cells });
    }
  }
  found.sort((p, q) => (p.name < q.name ? -1 : 1));
  found.forEach((w, i) => (w.letter = 'ABCDEFGHIJKL'[i]));
  return found;
}

export function pairwiseBeams() {
  const all = [];
  RANGE.forEach((x) => RANGE.forEach((y) => RANGE.forEach((z) => all.push([x, y, z]))));
  const inside = (p) => p.every((v) => v >= 0 && v <= 2);
  const lines = new Set();
  for (const p of all) {
    for (const q of all) {
      const d = q.map((v, i) => v - p[i]);
      const steps = Math.max(...d.map(Math.abs));
      if (steps === 0) continue;
      const unit = d.map((v) => v / steps);
      if (!unit.every((v) => Number.isInteger(v))) continue; // not collinear on the grid
      if (unit.filter((v) => v !== 0).length < 2) continue; // axis lines are not beams
      let start = p;
      while (inside(start.map((v, i) => v - unit[i]))) start = start.map((v, i) => v - unit[i]);
      const line = [];
      for (let c = start; inside(c); c = c.map((v, i) => v + unit[i])) line.push(key(c));
      // Normalise direction: a line and its reverse are the same beam.
      const forward = line.join('-');
      const backward = [...line].reverse().join('-');
      lines.add(forward < backward ? forward : backward);
    }
  }
  return [...lines].sort();
}

const count = (world, beam) => beam.split('-').filter((c) => world.cells.has(c)).length;

/** Can a set of worlds be identified in `shots` beams against any legal answer? */
function canForce(worlds, beams, shots) {
  if (worlds.length <= 1) return true;
  if (shots === 0) return false;
  return beams.some((b) => {
    const groups = new Map();
    for (const w of worlds) groups.set(count(w, b), [...(groups.get(count(w, b)) ?? []), w]);
    return groups.size > 1 && [...groups.values()].every((g) => canForce(g, beams, shots - 1));
  });
}

// The four cases, restated here instead of imported from core/levels.js, so a
// wrong budget or beam filter in the game shows up as a disagreement.
// corners: the beam's cells change in all three coordinates (a space diagonal).
// long: the beam crosses the whole cube (three cells).
const changesEveryAxis = (beam) => [0, 1, 2].every((i) => new Set(beam.split('-').map((c) => c[i])).size > 1);
const CASES = {
  classic: { budget: 3, allows: () => true },
  corners: { budget: 3, allows: changesEveryAxis },
  long: { budget: 4, allows: (beam) => beam.split('-').length === 3 },
  two: { budget: 2, allows: () => true },
};
const MODES = ['play', 'reverse'];
const SHOT = /^([0-2]{3}(?:-[0-2]{3})+):([0-3])$/; // one beam key, a colon, one digit 0-3

/**
 * Replay a shared game under the verifier's own rules. Returns
 * { ok, steps, survivors } or { ok: false, error, steps }.
 * The shot list may be left off: "v1;classic;play" is an empty game.
 */
export function checkTranscript(worlds, beams, text) {
  const steps = [];
  const fail = (error) => ({ ok: false, error, steps });
  if (typeof text !== 'string' || text.length > 400) return fail('transcript is missing or longer than 400 characters');
  const fields = text.split(';');
  const [version, caseId, mode, shots = ''] = fields;
  if (version !== 'v1') return fail(`unknown version ${version}`);
  if (fields.length < 3 || fields.length > 4) return fail(`expected 4 fields separated by ";", found ${fields.length}`);
  if (!MODES.includes(mode)) return fail(`unknown mode ${mode}`);
  if (!Object.hasOwn(CASES, caseId)) return fail(`unknown case ${caseId}`);
  const rules = CASES[caseId];

  let alive = worlds;
  for (const part of shots ? shots.split(',') : []) {
    const match = SHOT.exec(part);
    if (!match) return fail(`malformed shot "${part}" (expected cells:reading, e.g. 000-011-022:1)`);
    const [, beam, digit] = match;
    const reading = Number(digit);
    // Keys must be written exactly as the game writes them (smaller end first).
    if (!beams.includes(beam)) return fail(`not a beam: ${beam}`);
    if (!rules.allows(beam)) return fail(`beam ${beam} is not allowed in the ${caseId} case`);
    if (steps.length >= rules.budget) return fail(`shot ${steps.length + 1} is over the ${caseId} budget of ${rules.budget}`);
    if (alive.length === 1) return fail(`shot ${steps.length + 1} comes after the object was already identified`);
    if (reading > beam.split('-').length) return fail(`beam ${beam} passes ${beam.split('-').length} cells and cannot read ${reading}`);
    alive = alive.filter((w) => count(w, beam) === reading);
    steps.push({ beam, reading, alive: alive.map((w) => w.letter).join('') });
    if (!alive.length) return fail(`no world fits after ${part}`);
  }
  return { ok: true, steps, survivors: alive.map((w) => w.letter).join('') };
}

export function runChecks() {
  const results = [];
  const check = (name, pass, detail = '') => results.push({ name, pass: Boolean(pass), detail });

  const worlds = bruteForceWorlds();
  const beams = pairwiseBeams();
  check('worlds from brute force', worlds.length === 12, `${worlds.length} of 19683 height maps`);
  check('beams from cell pairs', beams.length === 82, `${beams.length} beams`);
  check('readings', worlds.length * beams.length === 984, `${worlds.length * beams.length} world/beam readings`);

  let separating = 0;
  for (let i = 0; i < beams.length; i++) {
    for (let j = i + 1; j < beams.length; j++) {
      const sigs = new Set(worlds.map((w) => `${count(w, beams[i])}${count(w, beams[j])}`));
      if (sigs.size === 12) separating++;
    }
  }
  check('no fixed pair of beams separates all 12', separating === 0, `${separating} separating pairs`);

  let triples = 0;
  let goodTriples = 0;
  for (let i = 0; i < beams.length; i++) {
    for (let j = i + 1; j < beams.length; j++) {
      for (let k = j + 1; k < beams.length; k++) {
        triples++;
        const s = new Set(worlds.map((w) => `${count(w, beams[i])}${count(w, beams[j])}${count(w, beams[k])}`));
        if (s.size === 12) goodTriples++;
      }
    }
  }
  check('fixed triples that separate all 12', goodTriples === 1992 && triples === 88560, `${goodTriples} of ${triples}`);
  check('two adaptive beams are not enough', !canForce(worlds, beams, 2));
  check('three adaptive beams are enough', canForce(worlds, beams, 3));
  const goodFirst = beams.filter((b) => {
    const groups = new Map();
    for (const w of worlds) groups.set(count(w, b), [...(groups.get(count(w, b)) ?? []), w]);
    return [...groups.values()].every((g) => canForce(g, beams, 2));
  }).length;
  check('first beams that keep a three-shot win', goodFirst === 78, `${goodFirst} of ${beams.length}`);
  const long = beams.filter((b) => b.split('-').length === 3);
  check('long-shots case needs four', !canForce(worlds, long, 3) && canForce(worlds, long, 4));

  const fixed = ['000-011-022', '001-100', '011-110'].map(
    (b) => beams.find((x) => x === b || x === b.split('-').reverse().join('-')),
  );
  const sigs = worlds.map((w) => fixed.map((b) => count(w, b)).join(''));
  check('fixture beams A, B, C give 12 distinct signatures', new Set(sigs).size === 12, sigs.join(' '));

  return { worlds, beams, results };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const started = performance.now();
  const { worlds, beams, results } = runChecks();
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  const transcript = process.argv[2];
  if (transcript) {
    const t = checkTranscript(worlds, beams, transcript);
    for (const s of t.steps ?? []) console.log(`      ${s.beam} read ${s.reading} -> still possible: ${s.alive}`);
    console.log(t.ok ? `PASS  transcript is consistent; survivors ${t.survivors}` : `FAIL  transcript: ${t.error}`);
    results.push({ name: 'transcript', pass: t.ok }); // counted whether it passes or fails
  }
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed in ${Math.round(performance.now() - started)} ms`);
  process.exit(failed ? 1 : 0);
}
