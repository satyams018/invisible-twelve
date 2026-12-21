# The Invisible Twelve

**Two different cubes. Twenty-seven identical measurements. How many more questions will force the truth?**

Nine beads are sealed in a 3×3×3 glass cube. Every straight line through it along x, y or z passes through exactly one bead. Those 27 perfect readings fit **twelve** different arrangements. You get three diagonal beams. A machine answers each one, and it is allowed to change its mind about which object is inside, as long as it never gives a reading that no arrangement could produce.

Can you force it to commit? And when it escapes, can you prove it didn't cheat?

**Discipline:** Freestyle (Code Olympics Winter 2026)

**Play now:** [satyams018.github.io/invisible-twelve](https://satyams018.github.io/invisible-twelve/)  ·  **Demo video (79 s):** [`docs/demo.mp4`](docs/demo.mp4)  ·  **Print the cards:** [`print.html`](print.html)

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

To check the maths without trusting the page: `npm ci && npm run check` runs 74 tests (7 of them in headless Chrome) and an independent brute-force checker.

## Why it exists

Most deduction games hide a fixed answer and check your guess against it. Here there is no fixed answer. The machine is an honest adversary: it keeps every arrangement consistent with your readings and answers whichever way keeps the hardest cases open. That turns "find the object" into "design an experiment that leaves no escape", which is what real measurement is like. Being unlucky is never the explanation. Either your beams cornered it or they didn't, and the game shows you exactly where you lost control.

Splitting evenly is not enough. In [the guided case after its first beam](https://satyams018.github.io/invisible-twelve/#g=v1%3Bclassic%3Bplay%3B000-011-022%3A1), 50 beams split the six remaining arrangements as evenly as possible, and 14 of them still lose. What matters is which arrangements a beam leaves together, not just how many. This happens in 6 of the 842 unsolved positions the game can reach, which is why the machine plays exact minimax instead of maximising information.

Because the machine's moves look like cheating, the game gives you three ways to check it without trusting the page:

1. **The reveal** lists, for every arrangement, the shot that ruled it out and the reading it would have given.
2. **A transcript** of every game lives in the URL. Anyone can replay it, and [`verify/independent.mjs`](verify/independent.mjs), a separate checker that shares no code with the game, recomputes it under its own copy of the rules (case, shot budget, allowed beams, readings 0 to 3). A test feeds both the same hostile links and requires the same verdict.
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
npm test                                  # 74 tests: game logic, cross-check, headless Chrome, council gate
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

`council/` and `.claude/skills/council/` hold a small multi-model review loop used while building the project. It is not part of the game. It runs inside Claude Code as subagents, so it uses the Claude plan Claude Code is signed in with. It never calls the paid API and needs no API key.

1. **Two reviewers** (an Opus subagent and a Sonnet subagent) each read the source, tests and README. They score the project against the contest's published criteria ([`council/criteria.md`](council/criteria.md)) and propose specific improvements.
2. **Debate:** each reviewer critiques the other's proposals (keep, revise or drop) and names what the other missed.
3. **The judge** (an Opus subagent) picks one or two proposals and writes exact find-and-replace edits to `verdict.json`.
4. **The gate** is plain code, not a model ([`council/apply.mjs`](council/apply.mjs), [`council/gate.mjs`](council/gate.mjs)). It validates every file against [`council/schemas.mjs`](council/schemas.mjs), then applies the edits in a separate git worktree on a new `council/…` branch. It commits only if lint, every test and the independent verifier pass and the test count did not shrink. It refuses edits outside the game code, tests and docs, and refuses edits that skip tests. Nothing reaches `main` until the branch is merged, which is a separate step after the gate. In this project Claude Code made those merges on my standing instruction (see [How AI tools were used](#how-ai-tools-were-used)).

Run a round by opening Claude Code in this folder and typing `/council`, then:

```bash
git log -p main..council/<name>   # review, then merge or delete the branch
```

Each round's reviews, debate, verdict and outcome are kept in `council/logs/<name>/` (git-ignored).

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

AI wrote nearly all of this repository, so here is plainly who did what.

**Me.** I brought the concept and a written plan: twelve Latin-square arrangements of a 3×3×3 cube with identical readings along all 27 axis lines, an adversary that never commits to one, and a reveal proving it never cheated. I asked Claude Code to improve it through brainstorming and research. I chose the council design (Opus and Sonnet reviewers, an Opus judge, changes on a branch, runs only when I start it), later required no per-token API billing (so the API runner became subagents), chose each round's focus and approved every push.

**Claude Code (Claude Opus 5.5)** did the engineering. It:

- re-checked the plan's numbers with a throwaway script first (12 worlds, 82 beams, 0 of 3,321 pairs separate, minimax depth 3), which also showed full-length beams need 4 shots;
- wrote the code, tests, docs, README prose and demo captions, and recorded the video with [`scripts/record-demo.mjs`](scripts/record-demo.mjs);
- ran lint, tests and the verifier before committing code. Once it committed a fix to `scripts/serve.mjs` with its test failing, because a shell `&&` chain checked grep's exit code, not the test's. It was amended before any push; it now checks the real exit code;
- made the merge commits, on my standing instruction to merge if the score improved, after the gate passed and it reviewed the diff.

**The review council** ([`council/`](council/), [`.claude/skills/council/`](.claude/skills/council/SKILL.md)) is Claude subagents: two reviewers who critique each other, and a judge who writes edits. Commits carrying the line "Proposed by the council (…)" were made by the gate ([`council/apply.mjs`](council/apply.mjs), [`council/gate.mjs`](council/gate.mjs)) only if lint, every test and the verifier passed and the test count did not shrink. The round-4 interface changes were the judge's plan, implemented by Claude Code directly, not through the gate. In round 3 the reviewers corrected each other (wrong six arrangements; 3,828 beam pairs instead of 3,321). In round 5 a reviewer found the verifier passed 15 of 29 hostile transcripts the game rejects, since tightened in `verify/independent.mjs`. Round logs stay local in `council/logs/` (git-ignored).

**Checks.** The maths figures in this README are checked by [`test/readme.test.js`](test/readme.test.js) and the verifier; the test total and video length are updated by hand. Every commit is under my git identity with a `Co-Authored-By: Claude Opus 5.5` trailer, dated 21 December 2026. Claude Code drafted this section; the council checked it against the git history.

## Limitations

- The 3×3×3 puzzle is small by design, so the solver is exhaustive. Larger cubes would need a different approach.
- I checked keyboard play, reduced motion and narrow screens by hand in Chrome only. No formal screen-reader audit has been done.
- The guided case is scripted by beam choice. The machine's replies on it are computed, not hard-coded.
- A play-mode link may carry any reading some arrangement allows, not only the machine's reply. That is how what-if branches are shared. The game and the verifier check that readings are consistent, not that the machine gave them.
- Reverse mode (you hold the card) checks your answers for consistency, not honesty.
- The verifier recomputes the 2-, 3- and 4-shot results from the starting position only; the solver's answers for later positions are tested against the game's own code.
- The printed cards cover the classic case only. Links longer than 400 characters are refused.

## Prior art

As far as I know, these are the closest ideas:

- **Absurdle** and **Evil Hangman** also use an adversary that avoids committing to an answer, keeping as many candidates as it can. Here the machine keeps the group that needs the most further shots, solved exactly, so the game can say for any position whether a guaranteed win still exists.
- **Mastermind** and twenty questions: adaptive search, where each question depends on earlier answers. Knuth's 1977 Mastermind strategy is also worst-case (minimax).
- **Discrete tomography** reconstructs an object from line sums. Each of the twelve arrangements is a 3×3 Latin square read as a height map, which is why the 27 axis readings cannot tell them apart.

I have not found a game that combines an honest adversary solved exactly with an independent program, a URL transcript and a printed tree for checking it.

## License

MIT
