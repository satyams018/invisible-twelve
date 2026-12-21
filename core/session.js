// Pure game state transitions. Nothing here touches the DOM, so every rule
// the UI relies on can be tested in Node.
//
// A game is { levelId, budget, mode, history: [{ beamId, reading }] }.
// The surviving set is always recomputed from the history; it is never
// stored or trusted from outside.

import { generateWorlds, FULL_MASK, popcount } from './worlds.js';
import { generateBeams, readingMasks } from './beams.js';
import { createSolver } from './strategy.js';
import { getLevel } from './levels.js';

export const TRANSCRIPT_VERSION = 'v1';
const MAX_TRANSCRIPT_LENGTH = 400;

let sharedCtx = null;

/** Worlds, beams and reading masks. Built once; all pure data. */
export function createContext() {
  if (!sharedCtx) {
    const worlds = generateWorlds();
    const beams = generateBeams();
    sharedCtx = { worlds, beams, masks: readingMasks(worlds, beams), solvers: new Map() };
  }
  return sharedCtx;
}

export function solverFor(ctx, levelId) {
  if (!ctx.solvers.has(levelId)) {
    const level = getLevel(levelId);
    const ids = ctx.beams.filter(level.filter).map((b) => b.id);
    ctx.solvers.set(levelId, createSolver(ctx, ids));
  }
  return ctx.solvers.get(levelId);
}

export class ContradictionError extends Error {
  constructor(message, conflict) {
    super(message);
    this.name = 'ContradictionError';
    this.conflict = conflict; // indices into the history
  }
}

export function newGame(levelId, mode = 'play') {
  const level = getLevel(levelId);
  return { levelId, budget: level.budget, mode, history: [] };
}

/** Masks after each step: steps[0] is before any shot. */
export function replay(ctx, game) {
  const steps = [FULL_MASK];
  let mask = FULL_MASK;
  for (const { beamId, reading } of game.history) {
    mask &= ctx.masks[beamId].get(reading) ?? 0;
    steps.push(mask);
  }
  return steps;
}

export function survivors(ctx, game) {
  const steps = replay(ctx, game);
  return steps[steps.length - 1];
}

/**
 * Fire a beam. With no reading the adversary answers; with a reading (the
 * human plays the machine in reverse mode) it is checked for consistency.
 */
export function fire(ctx, game, beamId, reading) {
  const solver = solverFor(ctx, game.levelId);
  if (!solver.allowed.includes(beamId)) throw new Error('That beam is not allowed in this case');
  if (game.history.length >= game.budget) throw new Error('No shots left');
  const mask = survivors(ctx, game);
  if (popcount(mask) <= 1) throw new Error('The object is already identified');

  const answer = reading ?? solver.reply(mask, beamId);
  if (!Number.isInteger(answer) || answer < 0 || answer > 3) {
    throw new Error('A reading must be a whole number from 0 to 3');
  }
  const next = { ...game, history: [...game.history, { beamId, reading: answer }] };
  if (survivors(ctx, next) === 0) {
    throw new ContradictionError(
      'No arrangement fits all of these readings',
      minimalConflict(ctx, next.history),
    );
  }
  return next;
}

export function undo(game) {
  return { ...game, history: game.history.slice(0, -1) };
}

export function rewindTo(game, turns) {
  return { ...game, history: game.history.slice(0, turns) };
}

export function status(ctx, game) {
  const solver = solverFor(ctx, game.levelId);
  const mask = survivors(ctx, game);
  const count = popcount(mask);
  const shotsLeft = game.budget - game.history.length;
  const needed = count === 0 ? Infinity : solver.depth(mask);
  return {
    mask,
    count,
    shotsLeft,
    needed,
    solved: count === 1,
    canForce: needed <= shotsLeft,
    over: count === 1 || shotsLeft === 0,
  };
}

/**
 * The first shot after which a guaranteed win was no longer possible,
 * or null if the player never lost control.
 */
export function firstLosingTurn(ctx, game) {
  const solver = solverFor(ctx, game.levelId);
  const steps = replay(ctx, game);
  if (solver.depth(steps[0]) > game.budget) return { turn: -1, reason: 'unwinnable-from-start' };
  for (let i = 0; i < game.history.length; i++) {
    const leftBefore = game.budget - i;
    const leftAfter = leftBefore - 1;
    if (solver.depth(steps[i]) <= leftBefore && solver.depth(steps[i + 1]) > leftAfter) {
      return { turn: i, reason: 'lost-control' };
    }
  }
  return null;
}

/**
 * Smallest subset of history readings that no world satisfies.
 * Histories are at most a handful of shots, so subsets are enumerated by size.
 */
export function minimalConflict(ctx, history) {
  const n = history.length;
  for (let size = 1; size <= n; size++) {
    for (let bits = 1; bits < 1 << n; bits++) {
      if (popcount(bits) !== size) continue;
      let mask = FULL_MASK;
      for (let i = 0; i < n; i++) {
        if (bits & (1 << i)) mask &= ctx.masks[history[i].beamId].get(history[i].reading) ?? 0;
      }
      if (mask === 0) return [...Array(n).keys()].filter((i) => bits & (1 << i));
    }
  }
  return [];
}

/**
 * "What if the machine had answered differently?"
 * Keeps shots before `turn`, replaces the answer at `turn` with `reading`,
 * then re-fires the player's later beams and lets the adversary answer them
 * afresh. Stops early if the object becomes identified.
 */
export function counterfactual(ctx, game, turn, reading) {
  if (!Number.isInteger(turn) || turn < 0 || turn >= game.history.length) {
    throw new Error('No such shot');
  }
  let branch = fire(ctx, { ...game, history: game.history.slice(0, turn) }, game.history[turn].beamId, reading);
  for (const { beamId } of game.history.slice(turn + 1)) {
    if (status(ctx, branch).solved) break;
    branch = fire(ctx, branch, beamId);
  }
  return branch;
}

/**
 * The beam the machine asks about next when the human holds the card
 * (reverse mode), or null once the card is identified or the shots are spent.
 */
export function machineQuestion(ctx, game) {
  const st = status(ctx, game);
  if (st.over) return null;
  return solverFor(ctx, game.levelId).bestBeams(st.mask)[0] ?? null;
}

/** Readings the machine could legally have given at `turn`, besides the real one. */
export function alternativeReadings(ctx, game, turn) {
  const before = replay(ctx, game)[turn];
  const { beamId, reading: actual } = game.history[turn];
  return [...solverFor(ctx, game.levelId).split(before, beamId).keys()]
    .filter((r) => r !== actual)
    .sort((a, b) => a - b);
}

// --- Shareable transcripts ---------------------------------------------------
// Format: v1;<levelId>;<mode>;<cells-key>:<reading>,...
// Beams are written by their cell sequence (e.g. 000-011-022), not internal ids,
// so a transcript stays readable and checkable by hand.

export function encodeTranscript(ctx, game) {
  const shots = game.history.map(({ beamId, reading }) => `${ctx.beams[beamId].key}:${reading}`);
  return [TRANSCRIPT_VERSION, game.levelId, game.mode, shots.join(',')].join(';');
}

export function decodeTranscript(ctx, text) {
  if (typeof text !== 'string' || text.length > MAX_TRANSCRIPT_LENGTH) {
    throw new Error('Transcript is missing or too long');
  }
  const [version, levelId, mode, shots = '', ...extra] = text.split(';');
  if (version !== TRANSCRIPT_VERSION) throw new Error(`Unknown transcript version: ${version}`);
  if (extra.length) throw new Error('Transcript has unexpected fields');
  if (!['play', 'reverse'].includes(mode)) throw new Error(`Unknown mode: ${mode}`);
  let game = newGame(levelId, mode);
  const byKey = new Map(ctx.beams.map((b) => [b.key, b.id]));
  for (const part of shots ? shots.split(',') : []) {
    const match = /^([0-2]{3}(?:-[0-2]{3}){1,2}):([0-3])$/.exec(part);
    if (!match) throw new Error(`Malformed shot: ${part}`);
    const beamId = byKey.get(match[1]);
    if (beamId === undefined) throw new Error(`Not a legal beam: ${match[1]}`);
    game = fire(ctx, game, beamId, Number(match[2])); // re-validates every step
  }
  return game;
}
