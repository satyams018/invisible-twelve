// The README quotes figures from the maths. Each one is recomputed here, so a
// change to the rules or to the text cannot leave a false claim behind.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { FULL_MASK } from '../core/worlds.js';
import { createContext, solverFor } from '../core/session.js';
import { countSeparatingSets } from '../core/design.js';
import { entropyTrap, reachableSets } from '../core/strategy.js';

const ctx = createContext();
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const n = (x) => x.toLocaleString('en-US');

test('the figures the README quotes match the computed values', () => {
  const { total, separating } = countSeparatingSets(
    ctx,
    ctx.beams.map((b) => b.id),
    3,
  );
  const classic = solverFor(ctx, 'classic');
  const keepWin = classic.allowed.filter((id) => classic.evaluate(FULL_MASK, id).cost <= 3).length;
  const guided = FULL_MASK & ctx.masks[ctx.beams.find((b) => b.key === '000-011-022').id].get(1);
  const trap = entropyTrap(classic, guided);
  const states = reachableSets(classic, FULL_MASK);
  const traps = states.filter((m) => entropyTrap(classic, m).losing.length > 0).length;
  assert.equal(guided.toString(2).replace(/0/g, '').length, 6, 'the README calls this state "the six"');
  const claims = [
    `${trap.ties.length} beams split the six remaining arrangements as evenly as possible, and ${trap.losing.length} of them still lose`,
    `${traps} of the ${states.length} unsolved positions`,
    `${n(separating)} of ${n(total)} sets of three`,
    `${keepWin} of the ${ctx.beams.length} first beams keep a three-shot win`,
    `1 in ${Math.round(total / separating)} fixed triples`,
    `(${ctx.beams.length} beams)`,
    `(${ctx.worlds.length * ctx.beams.length} world/beam readings)`,
    `needs **${solverFor(ctx, 'long').depth(FULL_MASK)}**`,
  ];
  for (const claim of claims) assert.ok(readme.includes(claim), `README should say "${claim}"`);
});

test('the verifier imports nothing from core/, only Node built-ins, as the README says', () => {
  assert.ok(readme.includes('imports nothing from core/'));
  const code = readFileSync(new URL('../verify/independent.mjs', import.meta.url), 'utf8');
  const imports = [...code.matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1] ?? m[2]);
  assert.ok(imports.length > 0, 'expected at least one import');
  for (const name of imports) assert.match(name, /^node:/, `verify/independent.mjs imports ${name}`);
});
