// Browser UI. All rules live in core/; this file only renders state and
// turns clicks into calls on the pure session functions.

import { LETTERS, FULL_MASK, popcount, maskMembers, compareWorlds, axisReadings } from '../core/worlds.js';
import { reading, beamLabel, findBeamByEnds } from '../core/beams.js';
import { LEVELS, getLevel } from '../core/levels.js';
import {
  createContext,
  solverFor,
  newGame,
  fire,
  undo,
  rewindTo,
  replay,
  status,
  firstLosingTurn,
  encodeTranscript,
  decodeTranscript,
  ContradictionError,
  counterfactual,
  alternativeReadings,
  machineQuestion,
} from '../core/session.js';
import { signatureGroups, countSeparatingSets } from '../core/design.js';
import { entropyTrap } from '../core/strategy.js';
import { cubeSVG, layersSVG } from './iso.js';
import { shortcutHint } from './shortcuts.js';
import { freshView, gameLink } from './view-state.js';
import { revealHeading } from './reveal.js';

const ctx = createContext();
const { worlds, beams } = ctx;
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const TOUR = [
  [[0, 0, 0], [0, 2, 2]],
  [[0, 0, 1], [1, 0, 0]],
  [[0, 1, 1], [1, 1, 0]],
].map(([a, b]) => findBeamByEnds(beams, a, b).id);

const app = {
  screen: 'intro', // intro | play | reveal | reverse
  levelId: 'classic',
  game: newGame('classic'),
  tour: false,
  selected: null, // beam id chosen but not fired
  preview: null, // beam id under the pointer
  hint: null,
  pins: [0], // world indices shown in the cube instead of the live view
  swapped: false,
  original: null, // transcript of a game the player rewound from
  secret: null, // reverse mode: the world the player holds, if they chose one
  countForMe: false,
  error: null,
  conflict: null,
  branch: null, // { from: transcript, note } when viewing a "what if" timeline
  design: [], // experiment designer: beam ids chosen in advance
};

let tripleStats = null; // computed on first use: about 70 ms

// --- helpers ---------------------------------------------------------------

function announce(text) {
  $('#announce').textContent = text;
}

/** For each world: the first shot it disagrees with, or null if it still fits. */
function eliminations(game) {
  return worlds.map((w) => {
    for (let i = 0; i < game.history.length; i++) {
      const { beamId, reading: said } = game.history[i];
      const would = reading(w, beams[beamId]);
      if (would !== said) return { turn: i, would, said };
    }
    return null;
  });
}

function splitText(mask, beamId) {
  const groups = [...solverFor(ctx, app.levelId).split(mask, beamId)].sort((a, b) => a[0] - b[0]);
  if (groups.length < 2) return 'Every remaining arrangement gives the same reading. This beam would waste a shot.';
  return `Could read ${groups.map(([r, m]) => `${r} (leaves ${popcount(m)})`).join(', ')}`;
}

/** A handful of beams spread across good and bad choices, so the list is not an answer key. */
function suggestions(mask) {
  const solver = solverFor(ctx, app.levelId);
  const scored = solver.allowed
    .filter((id) => solver.split(mask, id).size > 1)
    .map((id) => {
      const ev = solver.evaluate(mask, id);
      return { id, cost: ev.cost, biggest: Math.max(...ev.groups.map((g) => g.size)) };
    })
    .sort((a, b) => a.cost - b.cost || a.biggest - b.biggest || a.id - b.id);
  const want = Math.min(7, scored.length);
  const picks = new Set();
  for (let i = 0; i < want; i++) picks.add(scored[Math.round((i * (scored.length - 1)) / Math.max(1, want - 1))].id);
  if (app.tour && TOUR[app.game.history.length] !== undefined) picks.add(TOUR[app.game.history.length]);
  if (app.hint !== null) picks.add(app.hint);
  return [...picks].sort((a, b) => a - b);
}

function setHash() {
  const text = app.screen === 'intro' ? '' : `#g=${encodeURIComponent(encodeTranscript(ctx, app.game))}`;
  history.replaceState(null, '', text || location.pathname);
}

// --- stage (cube) ----------------------------------------------------------

function renderStage() {
  const st = status(ctx, app.game);
  const fired =
    app.screen === 'design'
      ? app.design.map((id, i) => ({ cells: beams[id].cells, kind: 'preview', label: i + 1 }))
      : app.game.history.map(({ beamId, reading: r }) => ({ cells: beams[beamId].cells, kind: 'fired', label: r }));
  const extra = [];
  const pending = app.preview ?? app.selected;
  if (pending !== null && app.screen !== 'reveal') extra.push({ cells: beams[pending].cells, kind: 'preview' });
  if (app.hint !== null && app.hint !== pending) extra.push({ cells: beams[app.hint].cells, kind: 'hint', label: 'hint' });
  const pendingCells = new Set(pending !== null ? beams[pending].cells.map((c) => c.join('')) : []);

  let cells;
  let caption;
  const showWorld = (w, kind = 'solid') =>
    w.cells.map((cell) => ({ cell, kind: pendingCells.has(cell.join('')) ? `${kind} hit` : kind }));

  if (app.screen === 'reverse' && app.secret !== null) {
    cells = showWorld(worlds[app.secret]);
    caption = app.countForMe
      ? `Your card is ${LETTERS[app.secret]}. Beads the machine's beam passes through are outlined.`
      : `Your card is ${LETTERS[app.secret]}. Count the beads on the beam yourself.`;
    if (!app.countForMe) cells = showWorld(worlds[app.secret]).map((c) => ({ ...c, kind: 'solid' }));
  } else if (app.pins.length === 2) {
    const [a, b] = app.pins.map((i) => worlds[i]);
    const diff = compareWorlds(a, b);
    cells = [
      ...diff.shared.map((cell) => ({ cell, kind: 'shared', title: 'in both' })),
      ...diff.onlyA.map((cell) => ({ cell, kind: 'only-a', title: `only in ${a.letter}` })),
      ...diff.onlyB.map((cell) => ({ cell, kind: 'only-b', title: `only in ${b.letter}` })),
    ];
    caption = `${a.letter} against ${b.letter}: amber beads are only in ${a.letter}, cyan rings only in ${b.letter}, grey in both. ${diff.onlyA.length} beads moved.`;
  } else if (app.pins.length === 1) {
    const w = worlds[app.pins[0]];
    cells = showWorld(w);
    if (app.screen === 'intro' && app.swapped) {
      const other = worlds[app.pins[0] === 0 ? 1 : 0];
      const moved = new Set(compareWorlds(w, other).onlyA.map((c) => c.join('')));
      cells = cells.map((c) => (moved.has(c.cell.join('')) ? { ...c, kind: 'solid hit', title: 'moved' } : c));
      caption = `One possible arrangement: ${w.letter}. The ${moved.size} outlined beads moved. Every straight-line reading stayed the same.`;
    } else {
      caption = `One possible arrangement: ${w.letter}.`;
    }
  } else {
    const alive = maskMembers(st.mask);
    const counts = new Map();
    for (const i of alive) for (const c of worlds[i].cells) counts.set(c.join(''), (counts.get(c.join('')) ?? 0) + 1);
    cells = [...counts].map(([k, n]) => {
      const cell = [...k].map(Number);
      const hit = pendingCells.has(k) ? ' hit' : '';
      return n === alive.length
        ? { cell, kind: `solid${hit}`, title: 'in every arrangement that still fits' }
        : { cell, kind: `ring${hit}`, label: n, title: `in ${n} of ${alive.length}` };
    });
    caption =
      alive.length === 1
        ? `Only ${LETTERS[alive[0]]} fits every reading. All shots replay across it.`
        : cells.some((c) => c.kind.startsWith('solid'))
          ? `Solid beads are in all ${alive.length} arrangements that still fit. A ring's number says in how many of them it appears.`
          : `No bead position is shared by all ${alive.length} arrangements yet. A ring's number says in how many of them it appears.`;
  }

  if (app.screen === 'design' && app.pins.length === 0) {
    caption = app.design.length
      ? `Your experiment: ${app.design.length} ${app.design.length === 1 ? 'beam' : 'beams'}, numbered. The rings overlay all twelve arrangements.`
      : 'All twelve arrangements overlaid. Choose beams on the right.';
  }

  $('#stage').innerHTML =
    cubeSVG({ size: 74, cells, beams: [...fired, ...extra], title: caption }) +
    `<p class="stage-caption">${esc(caption)}</p>`;
}

// --- desk ------------------------------------------------------------------

function scanPanels(world, same) {
  const r = axisReadings(world);
  const panel = (axis, name) => `
    <figure class="scan ${same ? 'same' : ''}">
      <table aria-label="${name}">${[0, 1, 2].map((a) => `<tr>${[0, 1, 2].map((b) => `<td>${r[axis][a * 3 + b]}</td>`).join('')}</tr>`).join('')}</table>
      <figcaption>${name}</figcaption>
    </figure>`;
  return `<div class="scan-panels">${panel('z', 'Looking down z')}${panel('y', 'Looking along y')}${panel('x', 'Looking along x')}</div>`;
}

function deskIntro() {
  const w = worlds[app.pins[0] ?? 0];
  return `
    <h2>Nine beads. Twenty-seven perfect readings. Twelve different objects.</h2>
    <p class="lede">Every straight line through this cube, along any axis, passes through exactly one bead. Those 27 readings fit ${worlds.length} different arrangements.</p>
    ${scanPanels(w, app.swapped)}
    <div class="row">
      <button type="button" class="${app.swapped ? '' : 'accent'}" data-action="swap">Swap the object</button>
    </div>
    <p class="muted small">You get three diagonal beams. A machine answers each one, and it is allowed to keep every arrangement that fits open for as long as it likes. It is never allowed to give a reading that no arrangement could produce.</p>
    <div class="row">
      <button type="button" class="primary" data-action="start-tour">Start the guided case</button>
      <button type="button" data-action="start-play">Play on my own</button>
      <button type="button" data-action="start-reverse">Play the machine</button>
    </div>`;
}

function shotLog(game, losing) {
  if (!game.history.length) return '';
  const steps = replay(ctx, game);
  return `<ol class="log">${game.history
    .map(
      ({ beamId, reading: r }, i) => `
      <li class="${losing && losing.turn === i ? 'lost-here' : ''}">
        Shot ${i + 1}: ${esc(beamLabel(beams[beamId]))} read <span class="r">${r}</span>.
        ${popcount(steps[i])} → ${popcount(steps[i + 1])} still fit.
        ${losing && losing.turn === i ? 'From here the machine could always escape.' : ''}
      </li>`,
    )
    .join('')}</ol>`;
}

function deskPlay() {
  const st = status(ctx, app.game);
  const level = getLevel(app.levelId);
  const solver = solverFor(ctx, app.levelId);
  if (st.over) return deskOver(st);

  const tourBeam = app.tour ? TOUR[app.game.history.length] : undefined;
  const tourText = [
    'Start with the long beam from the marked corner, (0,0,0) to (0,2,2). Hover it first: two arrangements read 3, six read 1, four read 0.',
    'Now the short beam from (0,0,1) to (1,0,0). Look at how it splits what is left before you fire.',
    'One more. The beam from (0,1,1) to (1,1,0) gives a different reading for each of the three that remain.',
  ][app.game.history.length];
  // Only the second guided step shows this, so only it pays for the count.
  // It gives numbers, not names: marking the losing beams would be an answer key.
  let trapNote = '';
  if (app.tour && app.game.history.length === 1) {
    const { ties, losing } = entropyTrap(solver, st.mask);
    if (losing.length) trapNote = ` ${ties.length} beams split these ${st.count} as evenly as possible, yet ${losing.length} of them still lose.`;
  }

  const verdict = st.canForce
    ? `<h2 class="verdict safe">You can still force a single answer in ${st.shotsLeft} ${st.shotsLeft === 1 ? 'shot' : 'shots'}.</h2>`
    : `<h2 class="verdict lost">The machine can now escape whatever you do. Use your shots to learn why.</h2>`;

  const list = suggestions(st.mask)
    .map((id) => {
      const b = beams[id];
      const isSel = app.selected === id;
      return `<li><button type="button" class="beam-choice ${app.hint === id || tourBeam === id ? 'is-hint' : ''}" data-action="select" data-beam="${id}" aria-pressed="${isSel}">
        <span class="where">${esc(beamLabel(b))}</span><span class="len">${b.length} cells</span>
        <span class="split">${esc(splitText(st.mask, id))}</span></button></li>`;
    })
    .join('');

  const options = solver.allowed
    .map((id) => `<option value="${id}" ${app.selected === id ? 'selected' : ''}>${esc(beamLabel(beams[id]))} (${beams[id].length} cells)</option>`)
    .join('');

  return `
    <p class="case-label">${esc(level.name)}</p>
    <div class="tally">
      <span><span class="num">${st.count}</span><span class="what">arrangements still fit</span></span>
      <span><span class="num">${st.shotsLeft}</span><span class="what">${st.shotsLeft === 1 ? 'shot' : 'shots'} left</span></span>
    </div>
    ${verdict}
    ${app.tour && tourText ? `<p class="guide">${tourText}${trapNote}</p>` : `<p class="muted small">${esc(level.blurb)}</p>`}
    <div class="row fire-row">
      <button type="button" class="primary" data-action="fire" ${app.selected === null ? 'disabled' : ''}>Fire the beam</button>
      <button type="button" data-action="hint">Show a best beam</button>
      <button type="button" data-action="undo" ${app.game.history.length ? '' : 'disabled'}>Undo</button>
    </div>
    <p class="small muted selected-split">${app.selected !== null ? esc(splitText(st.mask, app.selected)) : 'Pick a beam below. Its possible readings show here before you fire.'}</p>
    <ul class="beams" aria-label="Beams to try">${list}</ul>
    <details class="all-beams"><summary>Every legal beam (${solver.allowed.length})</summary>
      <label class="visually-hidden" for="beam-select">Choose any beam</label>
      <select id="beam-select"><option value="">Choose a beam</option>${options}</select>
    </details>
    <p class="small muted">${shortcutHint('play')}</p>
    ${shotLog(app.game)}
    ${app.original ? `<p class="small muted">You rewound an earlier game. <button type="button" data-action="restore">Put the original back</button></p>` : ''}`;
}

function deskOver(st) {
  const losing = firstLosingTurn(ctx, app.game);
  const won = st.solved;
  return `
    <h2>${won ? `It was ${LETTERS[maskMembers(st.mask)[0]]}.` : `${st.count} arrangements still fit.`}</h2>
    <p class="lede">${won ? `You forced a single answer in ${app.game.history.length} ${app.game.history.length === 1 ? 'shot' : 'shots'}.` : 'You are out of shots, and the machine never had to commit.'}</p>
    <div class="row">
      <button type="button" class="primary" data-action="reveal">Did the machine cheat?</button>
      <button type="button" data-action="again">Play again</button>
    </div>
    ${shotLog(app.game, losing)}`;
}

function deskReveal() {
  const st = status(ctx, app.game);
  const solver = solverFor(ctx, app.levelId);
  const gone = eliminations(app.game);
  const steps = replay(ctx, app.game);
  const losing = firstLosingTurn(ctx, app.game);
  const transcript = encodeTranscript(ctx, app.game);

  const timeline = app.game.history
    .map(({ reading: r }, i) => {
      const out = worlds.filter((_, w) => gone[w]?.turn === i);
      const alts = alternativeReadings(ctx, app.game, i);
      const whatIf = alts.length
        ? `<span class="whatif">${alts
            .map((a) => `<button type="button" class="link" data-action="whatif" data-turn="${i}" data-reading="${a}">What if it read ${a}?</button>`)
            .join(' ')}</span>`
        : '';
      return `<li>Shot ${i + 1} read <span class="r">${r}</span>. ${
        out.length ? `Ruled out ${out.map((w) => `${w.letter} (would read ${gone[w.index].would})`).join(', ')}.` : 'Ruled out nothing.'
      } Still open: ${maskMembers(steps[i + 1]).map((m) => LETTERS[m]).join(' ')}. ${whatIf}</li>`;
    })
    .join('');

  let story = '';
  let control = ''; // where control was lost, shown right under the headline
  if (st.solved) {
    // The last two worlds standing and the shot that parted them.
    const last = app.game.history.length - 1;
    const before = maskMembers(steps[last]);
    const winner = maskMembers(st.mask)[0];
    const rival = before.find((m) => m !== winner);
    if (rival !== undefined) {
      const b = beams[app.game.history[last].beamId];
      story = `<p>The machine kept ${LETTERS[rival]} alive until your last shot: ${esc(beamLabel(b))} reads ${reading(worlds[rival], b)} in ${LETTERS[rival]} but ${reading(worlds[winner], b)} in ${LETTERS[winner]}. It had to choose.</p>
        ${pairFigure(rival, winner, b)}`;
    }
  } else {
    const [a, b] = maskMembers(st.mask);
    const sep = solver.separatingBeam(a, b);
    story =
      st.count === 2
        ? `<p>Both of these fit every reading you took. The machine never had to choose between them.</p>`
        : `<p>${st.count} arrangements fit every reading you took (${maskMembers(st.mask).map((m) => LETTERS[m]).join(' ')}). Here are two of them. The machine never had to choose.</p>`;
    story += pairFigure(a, b, null);
    if (sep !== null) {
      story += `<p>${esc(beamLabel(beams[sep]))} would have told them apart: it reads ${reading(worlds[a], beams[sep])} in ${LETTERS[a]} and ${reading(worlds[b], beams[sep])} in ${LETTERS[b]}.</p>`;
    }
    if (losing && losing.turn >= 0) {
      const best = solver.bestBeams(steps[losing.turn])[0];
      control = `<p>Before shot ${losing.turn + 1}, ${esc(beamLabel(beams[best]))} would still have guaranteed a single answer. A beam that splits the last two is not always the beam that wins.</p>
        <div class="row"><button type="button" class="primary" data-action="rewind" data-turn="${losing.turn}">Rewind to before shot ${losing.turn + 1}</button></div>`;
    } else if (losing && losing.turn === -1) {
      control = `<p>The best possible play needs ${solver.depth(FULL_MASK)} shots and you had ${app.game.budget}.</p>`;
    }
  }

  const branchBox = app.branch
    ? `<div class="guide"><p>${esc(app.branch.note)}</p><button type="button" data-action="branch-back">Back to what actually happened</button></div>`
    : '';
  return `
    <h2>${revealHeading({
      solved: st.solved,
      letter: st.solved ? LETTERS[maskMembers(st.mask)[0]] : undefined,
      shots: app.game.history.length,
      losingTurn: st.solved ? null : losing?.turn,
      branch: Boolean(app.branch),
    })}</h2>
    ${branchBox}
    <p class="lede">The machine never picked an object in advance. It kept every arrangement that matched your readings, and answered whichever way kept the most hard cases open.</p>
    ${control}
    <ol class="log">${timeline}</ol>
    ${story}
    <h3>Check it without trusting this page</h3>
    <p class="small">This transcript is in the link. Anyone can replay it here, or run the separate checker from the repository:</p>
    <code class="transcript">node verify/independent.mjs "${esc(transcript)}"</code>
    <div class="row">
      <button type="button" data-action="copy-link">Copy a link to this game</button>
      <button type="button" data-action="again">Play again</button>
    </div>`;
}

function pairFigure(a, b, beam) {
  const fig = (i) => {
    const w = worlds[i];
    const hit = beam ? new Set(beam.cells.map((c) => c.join(''))) : new Set();
    const cells = w.cells.map((cell) => ({ cell, kind: hit.has(cell.join('')) ? 'solid hit' : 'solid' }));
    return `<figure>${cubeSVG({ size: 30, cells, beams: beam ? [{ cells: beam.cells, kind: 'preview' }] : [], showAxes: false, title: `Arrangement ${w.letter}` })}<figcaption>${w.letter}</figcaption></figure>`;
  };
  return `<div class="pair">${fig(a)}${fig(b)}</div>`;
}

function deskReverse() {
  const st = status(ctx, app.game);
  const head = `<h2>Play the machine</h2>`;
  if (st.solved) {
    return `${head}<p class="lede">Your card is ${LETTERS[maskMembers(st.mask)[0]]}. I needed ${app.game.history.length} ${app.game.history.length === 1 ? 'beam' : 'beams'}.</p>
      ${shotLog(app.game)}
      <div class="row"><button type="button" class="primary" data-action="start-reverse">Hold another card</button><button type="button" data-action="undo">Undo the last answer</button></div>`;
  }
  if (st.shotsLeft === 0) {
    return `${head}<p class="lede">Out of beams with ${st.count} cards still possible: ${maskMembers(st.mask).map((m) => LETTERS[m]).join(' ')}.</p>${shotLog(app.game)}
      <div class="row"><button type="button" class="primary" data-action="start-reverse">Start again</button></div>`;
  }
  const ask = app.selected; // set by render() before the cube is drawn
  const conflict = app.conflict
    ? `<div class="error"><p><strong>No card gives all of those readings.</strong> These answers contradict each other: ${app.conflict
        .map((i) => `shot ${i + 1} (${esc(beamLabel(beams[app.conflict.history[i].beamId]))} read ${app.conflict.history[i].reading})`)
        .join(' and ')}. Recount and answer again. Nothing was recorded.</p></div>`
    : '';
  return `${head}
    <p class="lede">Hold one of the twelve cards, in your head, on paper or below. I will fire beams and you tell me how many beads each one passes through.</p>
    <p class="small muted">${app.secret === null ? 'Select a card below if you want to see it in the cube while you count.' : `You picked ${LETTERS[app.secret]}. <label><input type="checkbox" data-action="count-help" ${app.countForMe ? 'checked' : ''}> Outline the beads on the beam</label>`}</p>
    <p class="verdict">Beam ${app.game.history.length + 1}: ${esc(beamLabel(beams[ask]))}</p>
    <p class="small muted">It passes through ${beams[ask].cells.map((c) => `(${c.join(',')})`).join(', ')}.</p>
    ${conflict}
    <div class="reading-pad" role="group" aria-label="How many beads does it pass through?">
      ${[0, 1, 2, 3].slice(0, beams[ask].length + 1).map((n) => `<button type="button" data-action="answer" data-reading="${n}">${n}</button>`).join('')}
    </div>
    ${shotLog(app.game)}
    <div class="row"><button type="button" data-action="undo" ${app.game.history.length ? '' : 'disabled'}>Undo the last answer</button></div>
    <p class="small muted">${shortcutHint('reverse')}</p>`;
}

/** How many first beams keep a guaranteed win within the classic budget. */
function adaptiveFirst() {
  const solver = solverFor(ctx, 'classic');
  return solver.allowed.filter((id) => solver.evaluate(FULL_MASK, id).cost <= 3).length;
}

function deskDesign() {
  tripleStats ??= countSeparatingSets(ctx, beams.map((b) => b.id), 3);
  const groups = signatureGroups(ctx, app.design);
  const separated = groups.length === worlds.length;
  const collisions = groups.filter((g) => g.worlds.length > 1);
  const slots = [0, 1, 2]
    .map((slot) => {
      const id = app.design[slot];
      const opts = beams
        .map((b) => `<option value="${b.id}" ${id === b.id ? 'selected' : ''}>${esc(beamLabel(b))} (${b.length} cells)</option>`)
        .join('');
      return `<label class="slot">Beam ${slot + 1}
        <select data-slot="${slot}"><option value="">None</option>${opts}</select></label>`;
    })
    .join('');
  const verdict = !app.design.length
    ? '<p class="verdict">Choose up to three beams. You fire them all at once and cannot adapt.</p>'
    : separated
      ? `<p class="verdict safe">All twelve arrangements give different readings. This experiment always identifies the object.</p>`
      : `<p class="verdict lost">${collisions.length} ${collisions.length === 1 ? 'group' : 'groups'} of arrangements still read the same: ${collisions
          .map((g) => g.worlds.map((w) => LETTERS[w]).join(''))
          .join(', ')}.</p>`;
  return `
    <h2>Design an experiment</h2>
    <p class="lede">In play, you choose each beam after seeing the last reading. Here you commit to every beam before seeing any of them.</p>
    <div class="slots">${slots}</div>
    ${verdict}
    <p class="small muted">No single beam and no pair of beams can do it. Of the ${tripleStats.total.toLocaleString('en')} possible sets of three, only ${tripleStats.separating.toLocaleString('en')} work, about 1 in ${Math.round(tripleStats.total / tripleStats.separating)}. Playing adaptively is far easier: ${adaptiveFirst()} of the ${beams.length} possible first beams still leave a guaranteed three-shot win.</p>
    <div class="row">
      <button type="button" data-action="design-random">Try a random set of three</button>
      <button type="button" data-action="design-clear" ${app.design.length ? '' : 'disabled'}>Clear</button>
    </div>`;
}

function renderDesk() {
  const err = app.error ? `<div class="error"><p>${esc(app.error)}</p></div>` : '';
  const body = { intro: deskIntro, play: deskPlay, reveal: deskReveal, reverse: deskReverse, design: deskDesign }[app.screen]();
  $('#desk').innerHTML = err + body;
  const sel = $('#beam-select');
  if (sel) sel.addEventListener('change', () => select(sel.value === '' ? null : Number(sel.value)));
  for (const slot of document.querySelectorAll('[data-slot]')) {
    slot.addEventListener('change', () => {
      const chosen = [0, 1, 2].map((i) => (i === Number(slot.dataset.slot) ? slot.value : app.design[i] ?? ''));
      app.design = chosen.filter((v) => v !== '' && v !== undefined).map(Number);
      render();
    });
  }
}

// --- cards -----------------------------------------------------------------

function renderCards() {
  const gone = ['intro', 'reverse', 'design'].includes(app.screen) ? worlds.map(() => null) : eliminations(app.game);
  const designSig = new Map();
  if (app.screen === 'design' && app.design.length) {
    for (const g of signatureGroups(ctx, app.design)) for (const w of g.worlds) designSig.set(w, { sig: g.signature, shared: g.worlds.length > 1 });
  }
  const pending = app.preview ?? app.selected;
  $('#worlds').innerHTML = worlds
    .map((w, i) => {
      const g = gone[i];
      const pinA = app.pins[0] === i;
      const pinB = app.pins[1] === i;
      const hl = pending !== null ? beams[pending].cells.filter((c) => w.occupied.has(c[0] * 9 + c[1] * 3 + c[2])) : [];
      const readNow = pending !== null && !g ? ` Reads ${hl.length} on the selected beam.` : '';
      const secret = app.screen === 'reverse' && app.secret === i;
      const ds = designSig.get(i);
      return `<li class="card ${g ? 'gone' : ''} ${pinA || secret ? 'pinned' : ''} ${pinB ? 'pinned-b' : ''} ${ds?.shared ? 'collides' : ''}">
        <button type="button" data-action="pin" data-world="${i}" aria-pressed="${pinA || pinB || secret}"
          aria-label="Arrangement ${w.letter}${g ? `, ruled out by shot ${g.turn + 1}` : ''}.${readNow}">
          <span class="faces">
            <span class="face front"><span class="letter">${w.letter}</span>${pending !== null && !g ? ` <span class="small muted">reads ${hl.length}</span>` : ''}${ds ? ` <span class="small sig">reads ${[...ds.sig].join(' ')}</span>` : ''}${layersSVG(w.cells, { highlight: hl })}</span>
            <span class="face back"><span class="letter">${w.letter}</span>${g ? `<span class="why">Shot ${g.turn + 1} would read <strong>${g.would}</strong>. The machine said ${g.said}.</span>` : ''}</span>
          </span>
        </button></li>`;
    })
    .join('');
}

// Which header mode is on screen, so the nav can mark it.
const NAV_FOR_SCREEN = { play: 'start-play', reveal: 'start-play', reverse: 'start-reverse', design: 'start-design' };

function render() {
  // In reverse mode the machine's question must be known before the cube is
  // drawn, or the cube shows the previous beam (or none) while the desk asks the new one.
  if (app.screen === 'reverse') app.selected = machineQuestion(ctx, app.game);
  document.querySelectorAll('.top nav [data-action]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.action === NAV_FOR_SCREEN[app.screen])));
  renderStage();
  renderDesk();
  renderCards();
}

// --- actions ---------------------------------------------------------------

function select(id) {
  app.selected = id;
  app.error = null;
  render();
}

function startGame(mode, { tour = false } = {}) {
  if (mode === 'reverse' && app.levelId === 'two') app.levelId = 'classic';
  app.game = newGame(app.levelId, mode === 'reverse' ? 'reverse' : 'play');
  app.screen = mode === 'reverse' ? 'reverse' : 'play';
  Object.assign(app, freshView({ tour }));
  if (tour) app.levelId = 'classic';
  $('#case-select').value = app.levelId;
  setHash();
  render();
  $('#desk').focus({ preventScroll: true });
}

const actions = {
  swap() {
    app.pins = [app.pins[0] === 0 ? 1 : 0];
    app.swapped = true;
    announce(`Showing arrangement ${LETTERS[app.pins[0]]}. Six beads moved. All 27 readings are unchanged.`);
  },
  'start-tour': () => {
    app.levelId = 'classic';
    startGame('play', { tour: true });
  },
  'start-play': () => startGame('play'),
  'start-reverse': () => startGame('reverse'),
  select: (el) => select(app.selected === Number(el.dataset.beam) ? null : Number(el.dataset.beam)),
  fire() {
    if (app.selected === null) return;
    const before = status(ctx, app.game).count;
    try {
      app.game = fire(ctx, app.game, app.selected);
    } catch (e) {
      app.error = e.message;
      return;
    }
    const last = app.game.history.at(-1);
    const st = status(ctx, app.game);
    announce(`The beam read ${last.reading}. ${before - st.count} ruled out, ${st.count} still fit.`);
    app.selected = null;
    app.hint = null;
    app.pins = [];
    setHash();
  },
  hint() {
    const st = status(ctx, app.game);
    const best = solverFor(ctx, app.levelId).bestBeams(st.mask);
    app.hint = best.length ? best[0] : null;
    if (!st.canForce) app.error = 'No beam can guarantee a single answer from here. This is the beam that does best against the worst reply.';
  },
  undo() {
    app.game = undo(app.game);
    app.conflict = null;
    app.selected = null;
    app.hint = null;
    if (app.screen === 'reveal') app.screen = 'play';
    setHash();
  },
  reveal() {
    app.screen = 'reveal';
    app.pins = [];
    app.selected = null;
  },
  again: () => startGame('play', { tour: false }),
  rewind(el) {
    // From a what-if timeline, "Put the original back" returns to what actually happened.
    const original = app.branch?.from ?? encodeTranscript(ctx, app.game);
    app.game = rewindTo(app.game, Number(el.dataset.turn));
    app.screen = 'play';
    const hint = solverFor(ctx, app.levelId).bestBeams(status(ctx, app.game).mask)[0] ?? null;
    Object.assign(app, freshView({ tour: app.tour, original, hint }));
    setHash();
  },
  restore() {
    app.game = decodeTranscript(ctx, app.original);
    app.screen = 'reveal';
    Object.assign(app, freshView());
    setHash();
  },
  pin(el) {
    const i = Number(el.dataset.world);
    if (app.screen === 'reverse') {
      app.secret = app.secret === i ? null : i;
      return;
    }
    if (app.pins.includes(i)) app.pins = app.pins.filter((p) => p !== i);
    else app.pins = [...app.pins, i].slice(-2);
    app.swapped = false;
  },
  answer(el) {
    try {
      app.game = fire(ctx, app.game, app.selected, Number(el.dataset.reading));
      app.conflict = null;
      setHash();
    } catch (e) {
      if (e instanceof ContradictionError) {
        const tried = [...app.game.history, { beamId: app.selected, reading: Number(el.dataset.reading) }];
        app.conflict = Object.assign([...e.conflict], { history: tried });
        announce('Those readings contradict each other. Nothing was recorded.');
      } else {
        app.error = e.message;
      }
    }
  },
  whatif(el) {
    const turn = Number(el.dataset.turn);
    const r = Number(el.dataset.reading);
    const from = app.branch?.from ?? encodeTranscript(ctx, app.game);
    const actual = app.game.history[turn].reading;
    app.game = counterfactual(ctx, app.game, turn, r);
    const st = status(ctx, app.game);
    const outcome = st.solved
      ? `the object would have been ${LETTERS[maskMembers(st.mask)[0]]}, found in ${app.game.history.length} ${app.game.history.length === 1 ? 'shot' : 'shots'}`
      : `${st.count} arrangements would still fit`;
    app.branch = {
      from,
      note: `If shot ${turn + 1} had read ${r} instead of ${actual}, and your later beams were fired again with the machine answering afresh, ${outcome}.`,
    };
    app.screen = 'reveal';
    setHash();
  },
  'branch-back': () => {
    app.game = decodeTranscript(ctx, app.branch.from);
    app.branch = null;
    setHash();
  },
  'start-design': () => {
    app.screen = 'design';
    app.pins = [];
    app.selected = null;
    app.hint = null;
    app.error = null;
    history.replaceState(null, '', location.pathname);
    $('#desk').focus({ preventScroll: true });
  },
  'design-random': () => {
    const ids = beams.map((b) => b.id);
    const pick = new Set();
    while (pick.size < 3) pick.add(ids[Math.floor(Math.random() * ids.length)]);
    app.design = [...pick];
  },
  'design-clear': () => {
    app.design = [];
  },
  'count-help': () => {
    app.countForMe = !app.countForMe;
  },
  async 'copy-link'() {
    try {
      await navigator.clipboard.writeText(gameLink(location.href, encodeTranscript(ctx, app.game)));
      announce('Link copied.');
    } catch {
      app.error = 'Your browser blocked copying. The link is in the address bar.';
    }
  },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  if (el.dataset.action !== 'select' && el.dataset.action !== 'fire') app.error = null;
  const result = fn(el);
  if (result instanceof Promise) result.then(render);
  else render();
});

// Hovering or focusing a beam previews it on the cube and the cards.
function onPreview(ev) {
  const el = ev.target.closest?.('[data-beam]');
  const next = el ? Number(el.dataset.beam) : null;
  if (next !== app.preview) {
    app.preview = next;
    renderStage();
    renderCards();
  }
}
document.addEventListener('pointerover', onPreview);
document.addEventListener('focusin', onPreview);

document.addEventListener('keydown', (ev) => {
  if (ev.target.matches?.('input, select, textarea') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const key = ev.key.toLowerCase(); // the hint names F and U; Caps Lock or Shift should still work
  if (app.screen === 'reverse' && /^[0-3]$/.test(key)) {
    $(`[data-action="answer"][data-reading="${key}"]`)?.click();
  } else if (key === 'f' && app.screen === 'play') {
    $('[data-action="fire"]')?.click();
  } else if (key === 'u' && (app.screen === 'play' || app.screen === 'reverse')) {
    $('[data-action="undo"]:not([disabled])')?.click();
  }
});

$('#case-select').innerHTML = LEVELS.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
$('#case-select').addEventListener('change', (ev) => {
  app.levelId = ev.target.value;
  startGame(app.screen === 'reverse' ? 'reverse' : 'play');
});

// --- boot: replay a shared link, never trusting anything but the readings ---

function boot() {
  const m = /^#g=(.+)$/.exec(location.hash);
  if (m) {
    try {
      const game = decodeTranscript(ctx, decodeURIComponent(m[1]));
      const screen = game.mode === 'reverse' ? 'reverse' : status(ctx, game).over ? 'reveal' : 'play';
      Object.assign(app, freshView(), { levelId: game.levelId, game, screen });
    } catch (e) {
      // Really start fresh, so the page agrees with the address bar, which no longer holds a game.
      const error = `That link could not be replayed: ${e.message}. Starting a fresh case instead.`;
      Object.assign(app, freshView({ pins: [0], error }), { game: newGame(app.levelId), screen: 'intro' });
      history.replaceState(null, '', location.pathname);
    }
    $('#case-select').value = app.levelId;
  }
  render();
}

// The skip link moves focus itself: following href="#desk" would replace the
// #g= transcript in the address bar, which "Copy a link" and reloads rely on.
$('.skip').addEventListener('click', (ev) => {
  ev.preventDefault();
  $('#desk').focus();
});

// A pasted link changes only the hash in an open tab; replay it too.
// (The game's own updates use replaceState, which does not fire this.)
window.addEventListener('hashchange', boot);

boot();
