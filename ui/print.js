// Printable deck, built from the same generator and solver as the game, so
// the paper version can never drift from the screen version.

import { LETTERS, FULL_MASK, popcount, maskMembers } from '../core/worlds.js';
import { beamLabel, reading } from '../core/beams.js';
import { createContext, solverFor } from '../core/session.js';
import { strategyTree } from '../core/strategy.js';
import { layersSVG } from './iso.js';

const ctx = createContext();
const solver = solverFor(ctx, 'classic');
const { worlds, beams } = ctx;

const cellList = (b) => b.cells.map((c) => `(${c.join(',')})`).join(' ');

function cards() {
  return worlds
    .map(
      (w) => `<div class="card"><div class="letter">${w.letter}</div>${layersSVG(w.cells, { size: 16 })}
      <div class="key">Rows are x = 0, 1, 2 from the top. Columns are y = 0, 1, 2 from the left. The white square marks (0,0,0).</div></div>`,
    )
    .join('');
}

/** The machine's strategy (core/strategy.js) as nested lists a person can follow. */
function playbook(node) {
  if (node.world !== undefined) return `<p class="answer">The card is <strong>${LETTERS[node.world]}</strong>.</p>`;
  const b = beams[node.beamId];
  const branches = node.branches
    .map(({ reading: r, mask, next }) => `<li><span class="if">Reads ${r}</span> ${popcount(mask) > 1 ? `(${maskMembers(mask).map((i) => LETTERS[i]).join(' ')} left)` : ''}${playbook(next)}</li>`)
    .join('');
  return `<p class="ask">Ask beam <strong>${beamLabel(b)}</strong>: ${cellList(b)}</p><ul>${branches}</ul>`;
}

function answerKey() {
  const fixed = [
    [[0, 0, 0], [0, 2, 2]],
    [[0, 0, 1], [1, 0, 0]],
    [[0, 1, 1], [1, 1, 0]],
  ].map(([a, z]) => beams.find((b) => b.cells[0].join() === a.join() && b.cells.at(-1).join() === z.join()));
  const rows = worlds
    .map((w) => `<tr><th>${w.letter}</th><td>${w.key}</td>${fixed.map((b) => `<td>${reading(w, b)}</td>`).join('')}</tr>`)
    .join('');
  return `<table class="answers"><thead><tr><th>Card</th><th>Heights</th>${fixed.map((b, i) => `<th>Beam ${'ABC'[i]}<br><small>${cellList(b)}</small></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <p class="small">Heights: one group of three digits per x, read along y; each digit is the z of that column's bead. These three beams, fixed in advance, give every card a different reading. No two fixed beams can do that, and no strategy of two adaptive beams can corner a machine that answers legally.</p>`;
}

document.querySelector('#deck').innerHTML = `
  <section class="page">
    <h1>The Invisible Twelve</h1>
    <p class="intro">Twelve cards, nine beads each. Every straight line along x, y or z passes through exactly one bead on every card. Cut the cards out. One player holds a card in secret; the other asks diagonal beams and is told how many beads each passes through. Three well-chosen beams always find the card.</p>
    <div class="cards">${cards()}</div>
  </section>
  <section class="page">
    <h2>The machine's playbook</h2>
    <p class="intro">This is the strategy the game uses, printed in full. Follow it to play the machine without a computer. Every branch ends in one card within three questions, whatever answers you receive.</p>
    <div class="tree">${playbook(strategyTree(solver, FULL_MASK))}</div>
    <table class="score"><thead><tr><th>Round</th><th>Beam 1</th><th>Beam 2</th><th>Beam 3</th><th>Guess</th><th>Card</th></tr></thead>
      <tbody>${[1, 2, 3, 4, 5].map((n) => `<tr><td>${n}</td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table>
  </section>
  <section class="page">
    <h2>Answer key</h2>
    <p class="intro">Fold this page under before you play.</p>
    ${answerKey()}
  </section>`;
