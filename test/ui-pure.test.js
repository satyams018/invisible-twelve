// Tests for the pure drawing helpers and the printed playbook. No DOM needed.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FULL_MASK } from '../core/worlds.js';
import { reading } from '../core/beams.js';
import { strategyTree } from '../core/strategy.js';
import { createContext, solverFor } from '../core/session.js';
import { project, cubeSVG, layersSVG } from '../ui/iso.js';
import { shortcutHint } from '../ui/shortcuts.js';
import { freshView, gameLink } from '../ui/view-state.js';

const ctx = createContext();

test('shortcutHint names the keys bound on the play and reverse screens only', () => {
  assert.match(shortcutHint('play'), /F fires.*U undoes/);
  assert.match(shortcutHint('reverse'), /0 to 3.*U undoes/);
  for (const screen of ['intro', 'reveal', 'design']) assert.equal(shortcutHint(screen), '');
});

test('freshView clears every per-game field, keeps what it is given, and shares no arrays', () => {
  const view = freshView();
  for (const key of ['selected', 'hint', 'original', 'secret', 'error', 'conflict', 'branch']) assert.equal(view[key], null, key);
  assert.deepEqual(view.pins, []);
  assert.equal(view.tour || view.swapped || view.countForMe, false);
  for (const key of ['screen', 'game', 'levelId', 'design']) assert.ok(!(key in view), `${key} is not per-game view state`);
  assert.equal(freshView({ original: 'v1;classic;play;' }).original, 'v1;classic;play;');
  assert.equal(freshView({ original: 'x' }).branch, null);
  assert.notEqual(freshView().pins, freshView().pins);
});

test('gameLink replaces whatever hash the page has with the game transcript', () => {
  const t = 'v1;classic;play;000-011-022:1';
  assert.equal(gameLink('http://127.0.0.1:8000/#desk', t), 'http://127.0.0.1:8000/#g=v1%3Bclassic%3Bplay%3B000-011-022%3A1');
  assert.equal(gameLink('https://example.org/twelve/index.html?x=1', t), 'https://example.org/twelve/index.html?x=1#g=v1%3Bclassic%3Bplay%3B000-011-022%3A1');
});

test('the projection keeps every pair of cell centres at least half a cell apart', () => {
  const pts = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) pts.push(project([x, y, z], 1));
  let min = Infinity;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      min = Math.min(min, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
    }
  }
  assert.ok(min > 0.5, `closest cells are ${min.toFixed(3)} apart`);
  // A true isometric projection would put these two on the same point.
  assert.notDeepEqual(project([0, 0, 0], 1), project([1, 1, 1], 1));
});

test('cubeSVG draws 9 beads for a world and 18 empty cells, and escapes nothing unexpected', () => {
  const w = ctx.worlds[0];
  const svg = cubeSVG({ cells: w.cells.map((cell) => ({ cell, kind: 'solid' })), title: 'A' });
  assert.equal((svg.match(/class="bead solid"/g) ?? []).length, 9);
  assert.equal((svg.match(/class="cell"/g) ?? []).length, 18);
  assert.match(svg, /^<svg /);
  assert.ok(!svg.includes('NaN'));
});

test('layersSVG marks exactly the nine occupied cells', () => {
  const svg = layersSVG(ctx.worlds[3].cells);
  assert.equal((svg.match(/class="lc on/g) ?? []).length, 9);
  assert.equal((svg.match(/class="lc off"/g) ?? []).length, 18);
});

test('the printed playbook names every card within three questions, for every card', () => {
  const tree = strategyTree(solverFor(ctx, 'classic'), FULL_MASK);
  for (const w of ctx.worlds) {
    let node = tree;
    let asked = 0;
    while (node.world === undefined) {
      const r = reading(w, ctx.beams[node.beamId]);
      node = node.branches.find((b) => b.reading === r).next;
      asked++;
    }
    assert.equal(node.world, w.index, `card ${w.letter}`);
    assert.ok(asked <= 3, `card ${w.letter} needed ${asked}`);
  }
});

test('the reveal headline leads with the outcome', async () => {
  const { revealHeading } = await import('../ui/reveal.js');
  assert.equal(revealHeading({ solved: true, letter: 'D', shots: 3 }), 'It was D, in 3 shots. Every answer fit.');
  assert.equal(revealHeading({ solved: true, letter: 'A', shots: 1 }), 'It was A, in 1 shot. Every answer fit.');
  assert.equal(revealHeading({ solved: false, shots: 3, losingTurn: 1 }), 'You lost control at shot 2. Every answer still fit.');
  assert.equal(revealHeading({ solved: false, shots: 2, losingTurn: -1 }), 'This case cannot be won. Every answer fit.');
  assert.equal(revealHeading({ solved: true, letter: 'D', shots: 3, branch: true }), 'An alternative timeline.');
});
