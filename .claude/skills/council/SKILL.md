---
name: council
description: Run one review-council round on The Invisible Twelve. Two reviewer subagents (Opus and Sonnet) score the project against the contest criteria and debate, an Opus judge writes exact edits, and council/apply.mjs commits them on a council/ branch only if lint, tests and the verifier pass. Use when the user types /council or asks for a council round.
---

# Council round

Runs entirely inside Claude Code with subagents, so it uses the Claude plan Claude Code is signed in with. It never calls the Claude API directly and needs no API key.

Do not edit any project file yourself during a round. The only files written are the JSON files in the round folder; code changes reach the repository only through `council/apply.mjs`, which commits on a new branch and never touches `main` or the working copy.

## 0. Set up

1. Make sure the working tree is clean (`git status --porcelain --untracked-files=no` prints nothing) and `npm run check` passes. If not, stop and tell the user why.
2. Pick a round name: the current UTC time as `YYYY-MM-DDTHH-MM` (e.g. `2026-12-21T09-30`). Create `council/logs/<name>/` (git-ignored). Call it ROUND below and always pass the absolute path to subagents.
3. Read the summaries (`README.md`, not the whole folder) of the last five folders in `council/logs/`, if any, to list what earlier rounds shipped or had rejected. Pass that list to every subagent as "earlier rounds".

## 1. Reviews (in parallel)

Start two subagents in one message with the Agent tool, `subagent_type: "general-purpose"`:
- Reviewer A: `model: "opus"`, writes `ROUND/review-a.json`
- Reviewer B: `model: "sonnet"`, writes `ROUND/review-b.json`

Prompt for each (fill in the brackets):

> You are [Reviewer A/B] on a review council for "The Invisible Twelve", a contest entry in the Freestyle lane of Code Olympics Winter 2026, at [repo path]. Read `council/criteria.md` first: it has the judging criteria, weights and the entries ahead of this one. Then read the code (`core/`, `ui/`, `verify/`, `test/`), `README.md` and `docs/`, and run `npm run check`.
>
> Score each criterion 0–10 (the field's best is about 9) and propose two to four concrete, independently shippable improvements that would raise the weighted score most. Favour what a judge notices within three minutes, or removing a real risk of losing points. Ground every claim in the code and cite file paths. Do not invent results. Do not repeat these earlier rounds: [earlier rounds].
>
> Changes may only touch `core/`, `ui/`, `test/`, `verify/`, `docs/*.md`, `README.md`, `index.html`, `print.html`. Each must keep the code explainable by a student, and every behaviour change needs a test.
>
> Do not edit any repository file. Write only `[ROUND]/review-[a/b].json`, matching the `Review` schema in `council/schemas.mjs`:
> `{"scores":{"functionality":n,"mastery":n,"quality":n,"innovation":n},"strongest":"...","weakest":"...","proposals":[{"id":"short-slug","title":"...","criterion":"functionality|mastery|quality|innovation","rationale":"...","files":["..."],"size":"small|medium"}]}`
> Reply with one line when done.

## 2. Debate

When both files exist, use SendMessage to continue each reviewer, so each keeps what it read:
- To A: "Read `ROUND/review-b.json`. For each proposal, say keep, revise or drop, with a reason grounded in the code and the criteria; be willing to disagree. Then name the most important thing B missed. Write `ROUND/debate-a.json` matching the `Debate` schema: `{"critiques":[{"proposalId":"...","verdict":"keep|revise|drop","reason":"..."}],"missed":"..."}`. Edit nothing else."
- To B: the same with A's file, writing `ROUND/debate-b.json`.

## 3. Verdict

Start the judge: Agent tool, `subagent_type: "general-purpose"`, `model: "opus"`:

> You are the Judge of a review council for "The Invisible Twelve" at [repo path]. Read `council/criteria.md`, the four files in [ROUND] (two reviews and two critiques) and the code they refer to.
>
> Choose the proposal(s) that most raise the weighted score at the lowest risk: one, or two if both are small and unrelated. A proposal both reviewers would drop should not be chosen. Then write the exact edits, keeping the total change under about 150 lines, with a test for every behaviour change.
>
> Do not edit any repository file. Write only `[ROUND]/verdict.json` matching the `Verdict` schema in `council/schemas.mjs`:
> `{"chosen":["id"],"reasoning":"...","edits":[{"path":"...","find":"...","replace":"..."}],"commitMessage":"feat: ...","commitBody":"..."}`
> Each `find` must be copied exactly from the current file and occur exactly once in it; edits apply in order, each seeing the result of the ones before. An empty `find` creates a new file, with the whole file as `replace`. Code inside JSON strings needs escaping, so build the file with a short `node -e` script using `JSON.stringify` rather than typing JSON by hand.
>
> Before finishing, run `node council/apply.mjs [ROUND] --check` and fix the verdict until it prints `Outcome: valid`. To test the change itself, copy the repo to a scratch folder, apply your edits there and run `npm run check`; never apply them to the real repo. Reply with one line when done.

## 4. Gate

Run `node council/apply.mjs ROUND` yourself. It re-validates every file, applies the edits in a temporary git worktree on branch `council/<name>`, runs lint, tests and the verifier, and commits only if all pass and the test count did not drop. Otherwise it deletes the branch. It writes `ROUND/outcome.json` and a readable `ROUND/README.md`.

If it was rejected because checks failed, you may send the failure from `ROUND/README.md` to the judge with SendMessage once, ask for a corrected `verdict.json`, and run the gate again. Do not retry more than once.

## 5. Report

Tell the user, in a few lines:
- each reviewer's scores and the proposals chosen and why
- the outcome: the branch and commit, or why it was rejected
- how to review and merge it: `git log -p main..council/<name>`, then `git merge council/<name>` (or `git branch -D council/<name>` to discard)

Never merge, push or delete branches yourself unless the user asks.
