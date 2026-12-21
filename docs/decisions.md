# Design decisions

Short records of the choices that shape the project, with the alternatives considered.

## 1. Exact minimax over 12-bit masks

**Choice.** Represent the set of still-possible worlds as a 12-bit integer. Precompute, for each beam, a mask per possible reading. Solve `depth(S)` by memoised minimax over splitting beams only.

**Why.** There are at most 4,096 states and 82 beams, so the full game is solved exactly and instantly in the browser. The adversary is provably optimal, which is what makes "the machine didn't cheat, you lost control at shot 2" a true statement rather than a heuristic guess.

**Alternatives.** Information gain (entropy) heuristics are common for this kind of game, but they are not worst-case optimal. Measured on this puzzle: in 6 of the 842 reachable states, a beam that maximises entropy fails to guarantee a win that another beam would still force. (In one 6-world state, 14 of its 50 max-entropy beams lose.) A generic SAT/CSP solver would work but adds a dependency and hides the reasoning.

**Termination.** Only beams that split S into at least two nonempty groups recurse, so every call is on a strictly smaller set. The empty set throws, because it means the readings are inconsistent.

## 2. Deterministic adversary tie-breaks

**Choice.** Among the legal answers, the machine keeps the group with the greatest remaining depth, then the largest group, then the smallest reading.

**Why.** Reproducible games, shareable transcripts, and a guided route whose replies (1, 0, 0) are asserted in tests rather than hard-coded in the UI.

**Trade-off.** A randomised adversary would feel less predictable on replay. Rejected for now because reproducibility matters more for the "prove it didn't cheat" story.

## 3. History is the only state

**Choice.** A game stores only the list of `{ beamId, reading }`. Survivors, shots left and win/loss are always recomputed.

**Why.** Undo, rewind and replay come for free, and a shared link can't carry a forged result. Every transcript is re-validated on load: version, case, beam legality, reading range, budget and consistency.

## 4. An independent verifier with different algorithms

**Choice.** `verify/independent.mjs` imports nothing from `core/`. It brute-forces all 19,683 height maps, discovers beams from cell pairs, and searches the game tree on plain arrays.

**Why.** Two different implementations that agree on all 984 readings and on the 2/3/4-shot results give stronger evidence than many tests of one implementation. It also checks any transcript from the command line, under its own copy of the four cases (budgets and allowed beams). Trade-off: the rules now live in two places. A test feeds both the same hostile links and fails if their verdicts or survivors differ, so a drift shows up in CI.

## 5. Dimetric rather than isometric drawing

**Choice.** Custom axis angles (x at 26°, y at 120° with 0.55 scale, z at 0.95 scale).

**Why.** In true isometric projection, (x,y,z) and (x+1,y+1,z+1) land on the same pixel, so beads hide each other. The angles were picked by searching for the largest minimum distance between the 27 projected cell centres (0.55 cell widths against a 0.4-wide bead).

## 6. No framework, no build step

**Choice.** Vanilla ES modules, SVG and CSS. The game has no npm dependencies; ESLint, and zod for the review council, are development-only.

**Why.** Judges and players can open it from any static host. The UI is a handful of panels re-rendered from state, which doesn't need a virtual DOM.

**Trade-off.** Re-rendering panels with `innerHTML` is simple but would not scale to a large UI. All interpolated text goes through an escaping helper.

## 7. A review council whose output must pass a code gate

**Choice.** Two reviewer subagents (Opus and Sonnet) review independently, then critique each other. A judge subagent (Opus) writes edits as JSON. The council runs as a Claude Code skill. A plain-code gate validates the JSON, applies the edits in a git worktree on a new branch, and commits only if lint, all tests and the verifier pass and the suite did not shrink. Merging is a separate step outside the gate; here Claude Code merged a round after reviewing the diff, on the entrant's standing instruction to merge when the scores improved.

**Why.** Two different models disagree more usefully than one model asked twice, and the debate filters weak ideas before any code is written. Running as subagents uses the existing Claude Code plan, so there is no per-token API bill and no key to manage. The models never commit. Every safety decision is made by deterministic code, so a confident but wrong model can't land a regression.

**Alternatives.** A standalone script on the Claude API was built first and dropped: it bills per token, and the goal was no extra cost. A free-roaming agent that edits and commits directly would be simpler, but its actions are harder to bound. Committing straight to `main` was rejected: a change can pass the tests and still make the game worse, so the diff is reviewed before a separate merge.

**Limits.** The gate only knows what the tests know. Model-written tests run on the local machine during the gate. Edits are capped at 12 per round and 20,000 characters, and restricted to game code, tests and docs. The orchestration lives in a prompt (the skill), so the order of steps is followed by the model rather than enforced by code; the gate is what is enforced.
