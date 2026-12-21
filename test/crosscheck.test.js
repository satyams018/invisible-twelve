// The game and the independent verifier must agree on every world, every
// beam and every one of the 984 readings. Compared as sets, not by order.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { generateWorlds } from '../core/worlds.js';
import { generateBeams, reading } from '../core/beams.js';
import { createContext, decodeTranscript, survivors } from '../core/session.js';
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

// Hostile and edge-case links: the game and the verifier must agree on every
// one, and on the survivors when both accept. Same list as the review probe.
const repeat = (shot, times) => Array(times).fill(shot).join(',');
const HOSTILE = [
  'v1;classic;play;',
  'v1;classic;play',
  'v1;classic',
  'v1',
  '',
  'V1;classic;play;',
  'v1;nope;play;',
  'v1;__proto__;play;',
  'v1;classic;watch;',
  'v1;classic;play;000-011-022:1;x',
  'v1;classic;play;000-011-022:1,',
  'v1;classic;play;,000-011-022:1',
  'v1;classic;play;022-011-000:1', // reversed key
  'v1;classic;play;000-011-022:', // empty reading
  'v1;classic;play;000-011-022',
  'v1;classic;play;000-011-022:1e0',
  'v1;classic;play;000-011-022: 1',
  'v1;classic;play;000-011-022:0x1',
  'v1;classic;play;000-011-022:01',
  'v1;classic;play;000-011-022:4',
  'v1;classic;play;０００-011-022:1',
  'v1;classic;play;000-111-222:1',
  'v1;classic;play;000-001:0', // axis pair, not a beam
  'v1;classic;play;001-100:3', // two-cell beam cannot read 3
  'v1;classic;play;000-011-022:2',
  'v1;classic;play;000-011-022:3,001-100:2',
  `v1;classic;play;${repeat('000-011-022:1', 4)}`,
  'v1;classic;play;000-011-022:1,001-100:0,011-110:0',
  'v1;classic;play;000-011-022:1,001-100:0,011-110:0,000-011-022:1', // shot after solved
  'v1;classic;reverse;000-011-022:1,001-100:0,011-110:0',
  'v1;corners;play;000-011-022:1', // face beam in the corners case
  'v1;corners;play;000-111-222:1,001-110:0',
  `v1;corners;play;${repeat('000-111-222:1', 4)}`,
  'v1;long;play;001-100:0', // short beam in the long case
  'v1;long;play;000-111-222:0,002-011-020:0,000-111-222:1', // shot after solved, within budget
  `v1;long;play;${repeat('000-111-222:1', 4)}`,
  `v1;long;play;${repeat('000-111-222:1', 5)}`,
  'v1;two;play;000-011-022:1,001-100:0',
  'v1;two;play;000-011-022:1,001-100:0,011-110:0',
  `v1;classic;play;${'x'.repeat(500)}`,
];

test('the game and the verifier accept and reject the same transcripts', () => {
  const ctx = createContext();
  let accepted = 0;
  for (const text of HOSTILE) {
    let inGame = null;
    try {
      const mask = survivors(ctx, decodeTranscript(ctx, text));
      inGame = ctx.worlds.filter((w) => mask & (1 << w.index)).map((w) => w.key);
    } catch {
      // the game rejects it; inGame stays null
    }
    const v = checkTranscript(indep.worlds, indep.beams, text);
    assert.equal(v.ok, inGame !== null, `${JSON.stringify(text)}: game ${inGame ? 'accepts' : 'rejects'}, verifier ${v.ok ? 'accepts' : `rejects (${v.error})`}`);
    if (v.ok) {
      const inVerifier = [...v.survivors].map((letter) => indep.worlds.find((w) => w.letter === letter).name);
      assert.deepEqual(inVerifier.sort(), inGame.sort(), JSON.stringify(text));
      accepted++;
    }
  }
  assert.ok(accepted >= 8 && accepted < HOSTILE.length, `${accepted} accepted: the list needs both kinds`);
});

test('the verifier command counts the transcript as a check and exits 1 on a bad one', () => {
  const run = (t) => spawnSync(process.execPath, [fileURLToPath(new URL('../verify/independent.mjs', import.meta.url)), t], { encoding: 'utf8' });
  const good = run('v1;classic;play;000-011-022:1,001-100:0,011-110:0');
  assert.equal(good.status, 0);
  assert.match(good.stdout, /PASS {2}transcript is consistent; survivors D/);
  const bad = run('v1;classic;play;000-011-022:');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /FAIL {2}transcript: malformed shot/);
  const counts = (out) => /(\d+)\/(\d+) checks passed/.exec(out).slice(1).map(Number);
  const [goodPassed, goodTotal] = counts(good.stdout);
  const [badPassed, badTotal] = counts(bad.stdout);
  assert.equal(goodPassed, goodTotal);
  assert.deepEqual([badPassed, badTotal], [goodTotal - 1, goodTotal]);
});
