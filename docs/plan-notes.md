# Plan notes (21 Dec)

Changes made to the original build plan, and what is still open.

## Changed or added

- **Every number in the plan was verified before coding** (12 worlds, 82 beams, 0 of 3,321 pairs separate, minimax depth 3, guided replies 1/0/0 leaving C/D/L then D). All of them held.
- **Four cases instead of one puzzle.** Restricting the beam family changes the provable minimum: full-length beams only need 4 shots, corner-to-corner beams still need 3, and a 2-shot case is provably unwinnable. This answers the plan's main risk ("no reason to play twice") with no new content to author, and the solver proves each number at runtime.
- **Printed decision tree instead of beam stencils.** The deck prints the machine's full strategy, so two people can play without a computer and check by hand that every branch ends at one card within three questions.
- **Dimetric projection.** True isometric drawing made (x,y,z) and (x+1,y+1,z+1) coincide. The angles were found by search.
- **Entropy is not enough.** Measured: in 6 of 842 reachable states, a max-entropy beam is worst-case suboptimal. This is a concrete reason the game uses exact minimax, and a good line for the demo.
- **Suggestion list is not an answer key.** The desk shows about 7 beams spread from best to worst, ordered by position rather than by quality. The "Show a best beam" hint is a separate, explicit request.

## Done since the plan

- Public repo with GitHub Pages; the README links the live site.
- A 79 s demo recorded from the live UI (`docs/demo.mp4`).
- The "what if" toggle on the reveal (`counterfactual` in `core/session.js`).
- The entropy result is shown on the guided case's second step and checked in `test/strategy.test.js`.

## Still open (in priority order)

1. Human test: two people who haven't seen it play the guided case without help. Record what confused them.
2. Edit the "How AI tools were used" section of the README so it accurately describes your own process.
