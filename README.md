# The Invisible Twelve

**Two different cubes. Twenty-seven identical measurements. How many more questions will force the truth?**

Nine beads are sealed in a 3×3×3 glass cube. Every straight line through it along x, y or z passes through exactly one bead. Those 27 perfect readings fit **twelve** different arrangements. You get three diagonal beams. A machine answers each one, and it is allowed to change its mind about which object is inside, as long as it never gives a reading that no arrangement could produce.

Can you force it to commit? And when it escapes, can you prove it didn't cheat?

**Discipline:** Freestyle (Code Olympics Winter 2026)

**Play now:** [satyams018.github.io/invisible-twelve](https://satyams018.github.io/invisible-twelve/)  ·  **Demo video (74 s):** [`docs/demo.mp4`](docs/demo.mp4)  ·  **Print the cards:** [`print.html`](print.html)

![Mid-game: one beam fired, six arrangements still fit](docs/img/play.png)

## For judges: three minutes, no install

The [demo video](docs/demo.mp4) was recorded by driving the live game in headless Chrome ([`scripts/record-demo.mjs`](scripts/record-demo.mjs)). Every frame is the real UI; only the captions are overlaid.


| Time | Do this | What to notice |
|---|---|---|
| 0:00 | Open the [live site](https://satyams018.github.io/invisible-twelve/) and press **Swap the object**. | Six beads move. All 27 readings stay identical. |
| 0:30 | **Start the guided case** and fire the three suggested beams. | 12 → 6 → 3 → 1. Each ruled-out card flips to show the reading that ruled it out. |
| 1:15 | Press **Did the machine cheat?**, then **What if it read 3?** on shot 1. | The same three beams, replayed against a different legal answer, still find the object (A instead of D). |
| 1:45 | [Open a lost game](https://satyams018.github.io/invisible-twelve/#g=v1%3Bclassic%3Bplay%3B000-011-022%3A1%2C000-011-022%3A1%2C000-011-022%3A1) and press **Rewind**. | The game names the exact shot where you lost control, and the beam that would still have won. |
| 2:15 | Press **Design an experiment** and pick any two beams. | No pair works. Only 1,992 of 88,560 sets of three do. Adaptive play is far easier. |
| 2:40 | Open [**Print the cards**](https://satyams018.github.io/invisible-twelve/print.html). | The machine's whole strategy, printed as a tree two people can play with on paper. |

To check the maths without trusting the page: `npm ci && npm run check` runs 58 tests (4 of them in headless Chrome) and an independent brute-force checker.

## Why it exists

Most deduction games hide a fixed answer and check your guess against it. Here there is no fixed answer. The machine is an honest adversary: it keeps every arrangement consistent with your readings and answers whichever way keeps the hardest cases open. That turns "find the object" into "design an experiment that leaves no escape", which is what real measurement is like. Being unlucky is never the explanation. Either your beams cornered it or they didn't, and the game shows you exactly where you lost control.

Because the machine's moves look like cheating, the game gives you three ways to check it without trusting the page:

1. **The reveal** lists, for every arrangement, the shot that ruled it out and the reading it would have given.
2. **A transcript** of every game lives in the URL. Anyone can replay it, and [`verify/independent.mjs`](verify/independent.mjs), a separate checker that shares no code with the game, recomputes it.
3. **Paper.** The printable deck includes all twelve cards and the machine's full strategy as a decision tree, so two people can play it, and check it, with no computer.

## What you can do

| Mode | What happens |
|---|---|
| **Guided case** | Swap between two objects with identical readings, then fire three suggested beams and watch 12 → 6 → 3 → 1. |
| **Play on my own** | Choose any of the legal beams. Before you fire, each beam shows every reading it could give and how many arrangements each would leave. |
| **Did the machine cheat?** | After a game: every elimination, the last two arrangements standing, and the beam that separated them. |
| **Rewind** | If you lost, the game finds the first shot after which the machine could always escape. It shows the beam that would still have won from there, then rewinds you to try it. |
| **What if?** | On the reveal, every shot lists the other answers the machine could legally have given. Pick one and your later beams are fired again against fresh replies, so you can see whether your plan was robust or lucky. |
| **Design an experiment** | Commit to up to three beams before seeing any reading. Cards that would still collide are marked. Compare with adaptive play: 78 of the 82 first beams keep a three-shot win, but only 1 in 44 fixed triples works. |
| **Play the machine** | Hold a card and answer the machine's beams. If your answers contradict each other, it names the smallest set of readings that conflict and records nothing. |
| **Four cases** | Any diagonal beam (3 shots), corner-to-corner only (3), full-length beams only (needs **4**), and a two-shot case that cannot be won, so you can find out why. |

![After a loss: the reveal, the first losing shot and a rewind](docs/img/reveal.png)

## How to run it

Requires Node.js 22 or newer. There are no runtime dependencies and no build step.

```bash
git clone https://github.com/satyams018/invisible-twelve.git && cd invisible-twelve
npm ci              # dev tools only: ESLint
npm run serve       # then open http://localhost:8080/
```

ES modules don't load from `file://`, so open the page through the server, or any static host such as GitHub Pages.

### Check the claims

```bash
npm test                                  # 58 tests: game logic, cross-check, headless Chrome, council gate
npm run verify                            # independent brute-force checker
node verify/independent.mjs "v1;classic;play;000-011-022:1,001-100:0,011-110:0"   # check one game
npm run lint
```

Expected verifier output (10 checks, under a second):

```
PASS  worlds from brute force  (12 of 19683 height maps)
PASS  beams from cell pairs  (82 beams)
PASS  readings  (984 world/beam readings)
PASS  no fixed pair of beams separates all 12  (0 separating pairs)
PASS  fixed triples that separate all 12  (1992 of 88560)
PASS  two adaptive beams are not enough
PASS  three adaptive beams are enough
PASS  first beams that keep a three-shot win  (78 of 82)
PASS  long-shots case needs four
PASS  fixture beams A, B, C give 12 distinct signatures
```

The browser tests start the local server and load real pages in headless Chrome. If Chrome isn't installed they are skipped with a message; set `CHROME_PATH` to point at it.

CI runs lint, the test suite (including the browser tests) and the verifier on every push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

## Review council (development tool)

`council/` holds a small multi-model review loop used while building the project. It is not part of the game.

1. **Two reviewers** (Claude Opus 5.5 and Claude Sonnet 5.5) each read the source, tests and README. They score the project against the contest's published criteria ([`council/criteria.md`](council/criteria.md)) and propose specific improvements.
2. **Debate:** each reviewer critiques the other's proposals (keep, revise or drop) and names what the other missed.
3. **The judge** (Claude Opus 5.5) picks one or two proposals and writes exact edits, returned as schema-validated JSON.
4. **The gate** is plain code, not a model ([`council/gate.mjs`](council/gate.mjs)). It applies the edits in a separate git worktree on a new `council/…` branch, and commits only if lint, every test and the independent verifier pass and the test count did not shrink. It refuses edits outside the game code, tests and docs, and refuses edits that skip tests. Nothing reaches `main` until a person reviews and merges the branch.

```bash
ant auth login        # or put ANTHROPIC_API_KEY in .env (see .env.example)
npm run council:dry   # reviews, debate and verdict only; changes nothing
npm run council       # full round; passing changes land on a council/... branch
git log -p main..council/<branch>   # review, then merge or delete
```

Each round writes its reviews, debate, verdict, outcome and estimated cost to `council/logs/` (git-ignored). A round costs roughly $0.50–$2.



- **Cells** are (x, y, z) with each coordinate in {0, 1, 2}. The corner (0,0,0) is marked and never moves. Rotating the contents counts as a different arrangement.
- **Worlds.** Each axis line holding exactly one bead means each column (x, y) has one height z, and the height map is a 3×3 Latin square. There are exactly 12.
- **Beams** are maximal straight lines of grid cells whose direction has at least two nonzero components. There are 82: 60 of length 2 and 22 of length 3. A reading is the number of beads on the line. This is a toy scanner with exact counts, not a model of real attenuation or tomography.
- **Results** (each checked by two independent implementations): no two beams chosen in advance separate all 12 worlds (0 of 3,321 pairs), and only 1,992 of 88,560 fixed triples do. Three adaptive beams always do, and 78 of the 82 possible first beams keep that guarantee. Two never do against a legal adversary. With full-length beams only, four are needed.

These results apply only to this frame, this candidate set and this beam family.

## Architecture

```
core/            pure logic, no DOM; imported by the game, the print deck and the tests
  worlds.js      Latin-square enumeration, occupancy, 12-bit set helpers
  beams.js       line enumeration, readings, reading -> world-mask tables
  strategy.js    memoised minimax, adversary replies, best beams
  levels.js      the four cases (beam filter + shot budget)
  design.js      beams chosen in advance: signatures, collisions, counting separating sets
  session.js     game state as a replayable history, what-if branches, contradictions, transcripts
ui/
  iso.js         SVG cube (dimetric projection) and flat layer diagrams
  app.js         rendering and event handling
  print.js       cards, the machine's decision tree, answer key
verify/
  independent.mjs  brute-force checker; imports nothing from core/
test/            node:test suites, including a cross-check against the verifier
```

**Data flow.** A game is `{ levelId, budget, mode, history: [{ beamId, reading }] }`. The surviving set is never stored. It is always recomputed by intersecting precomputed masks, so a loaded transcript can't smuggle in a winner or a score.

See [`docs/decisions.md`](docs/decisions.md) for the main design choices and their trade-offs.

## Main decisions (summary)

- **Bitmask minimax over 12 worlds** instead of a general search. With 12 worlds there are at most 4,096 states, so the whole game tree is solved exactly in milliseconds, and the machine is provably optimal rather than heuristic.
- **An adversary with deterministic tie-breaks** (hardest group, then largest, then smallest reading). Replays are reproducible, and the guided route is a test fixture rather than a script.
- **A verifier with different algorithms** (brute force over 19,683 height maps, pairwise line discovery, plain tree search). Two implementations agreeing is stronger evidence than a large test count.
- **A dimetric projection.** True isometric maps (x,y,z) and (x+1,y+1,z+1) to the same point, which hid beads behind each other. The axes were chosen by a search that maximises the minimum gap between cell centres.
- **Vanilla ES modules, no build.** Nothing to install for players, and it hosts on any static server.

## How AI tools were used

> **Entrant: edit this section so it accurately describes your own process before submitting.**

This project was built during the contest window with Claude Code (Claude Opus 5.5) as a pair programmer. The game concept and the design plan came first. Claude Code then:

- independently re-checked every number in the plan with a throwaway script before any game code was written (12 worlds, 82 beams, 0 separating pairs, minimax depth 3), and found the 4-shot "long beams" variant used as a case;
- wrote most of the code in `core/`, `ui/`, `verify/` and `test/`, plus this README, under review;
- caught its own mistakes through tests. For example, it first expected 13 diagonal directions instead of 10, and a test exposed that.

All claims in this README come from the test suite or the verifier, not from the model.

Any commit whose message ends with "Proposed by the council" was written by the review council described above, then checked by the test gate and merged by hand.

## Limitations

- The 3×3×3 puzzle is small by design, so the solver is exhaustive. Larger cubes would need a different approach.
- I checked keyboard play, reduced motion and narrow screens by hand in Chrome only. No formal screen-reader audit has been done.
- The guided case is scripted by beam choice. The machine's replies on it are computed, not hard-coded.

## License

MIT
