// The README quotes figures from the maths. Each one is recomputed here, so a
// change to the rules or to the text cannot leave a false claim behind.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { FULL_MASK } from '../core/worlds.js';
import { createContext, solverFor } from '../core/session.js';
import { countSeparatingSets } from '../core/design.js';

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
  const claims = [
    `${n(separating)} of ${n(total)} sets of three`,
    `${keepWin} of the ${ctx.beams.length} first beams keep a three-shot win`,
    `1 in ${Math.round(total / separating)} fixed triples`,
    `(${ctx.beams.length} beams)`,
    `(${ctx.worlds.length * ctx.beams.length} world/beam readings)`,
    `needs **${solverFor(ctx, 'long').depth(FULL_MASK)}**`,
  ];
  for (const claim of claims) assert.ok(readme.includes(claim), `README should say "${claim}"`);
});
