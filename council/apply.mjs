#!/usr/bin/env node
// Applies a council verdict through the test gate. No model calls and no
// network: the reviews and verdict are produced by Claude Code subagents
// (see .claude/skills/council/SKILL.md), saved as JSON, then handed to this.
//
//   node council/apply.mjs <round-dir>            gate the verdict, commit on a branch if it passes
//   node council/apply.mjs <round-dir> --check    validate the files and edits only
//
// <round-dir> holds review-a.json, review-b.json, debate-a.json, debate-b.json
// and verdict.json. The outcome is written to <round-dir>/outcome.json and
// a readable summary to <round-dir>/README.md.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';

import { Review, Debate, Verdict, scoresInRange } from './schemas.mjs';
import { planEdits, applyAndCommit, runChecks, reader } from './gate.mjs';

const REPO = resolve(import.meta.dirname, '..');

/** Parse and validate one round file. Throws a message that says which file and why. */
export function loadJson(dir, name, schema) {
  const path = join(dir, name);
  if (!existsSync(path)) throw new Error(`${name} is missing from ${dir}`);
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`${name} is not valid JSON: ${err.message}`, { cause: err });
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`${name} does not match the expected shape: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return result.data;
}

export function loadRound(dir) {
  const round = {
    reviews: { a: loadJson(dir, 'review-a.json', Review), b: loadJson(dir, 'review-b.json', Review) },
    debate: { aOnB: loadJson(dir, 'debate-a.json', Debate), bOnA: loadJson(dir, 'debate-b.json', Debate) },
    verdict: loadJson(dir, 'verdict.json', Verdict),
  };
  for (const [who, rev] of Object.entries(round.reviews)) {
    if (!scoresInRange(rev)) throw new Error(`review-${who}.json has a score outside 0-10`);
  }
  return round;
}

export function renderSummary(name, round, outcome) {
  const r = (x) => (x ? `${x.functionality} / ${x.mastery} / ${x.quality} / ${x.innovation}` : '');
  const proposals = (rev) => (rev?.proposals ?? []).map((p) => `- **${p.id}** (${p.criterion}, ${p.size}): ${p.title}. ${p.rationale}`).join('\n');
  const critiques = (d) => (d?.critiques ?? []).map((c) => `- ${c.proposalId}: **${c.verdict}**. ${c.reason}`).join('\n');
  const v = round?.verdict;
  return `# Council round ${name}

Outcome: **${outcome.outcome}**${outcome.reason ? ` (${outcome.reason})` : ''}${outcome.branch ? `, branch \`${outcome.branch}\` (${outcome.sha})` : ''}

## Scores (functionality / mastery / quality / innovation)
- Reviewer A (Opus): ${r(round?.reviews?.a?.scores)}
- Reviewer B (Sonnet): ${r(round?.reviews?.b?.scores)}

## Reviewer A
Strongest: ${round?.reviews?.a?.strongest ?? ''}
Weakest: ${round?.reviews?.a?.weakest ?? ''}

${proposals(round?.reviews?.a)}

## Reviewer B
Strongest: ${round?.reviews?.b?.strongest ?? ''}
Weakest: ${round?.reviews?.b?.weakest ?? ''}

${proposals(round?.reviews?.b)}

## Debate
A on B's proposals:
${critiques(round?.debate?.aOnB)}
Missed by B: ${round?.debate?.aOnB?.missed ?? ''}

B on A's proposals:
${critiques(round?.debate?.bOnA)}
Missed by A: ${round?.debate?.bOnA?.missed ?? ''}

## Verdict
Chosen: ${(v?.chosen ?? []).join(', ')}

${v?.reasoning ?? ''}

Commit: \`${v?.commitMessage ?? ''}\`
Files: ${[...new Set((v?.edits ?? []).map((e) => e.path))].join(', ')}
${outcome.failure ? `\n## Why it was rejected\n\`\`\`\n${outcome.failure}\n\`\`\`\n` : ''}`;
}

function main() {
  const [dirArg, flag] = process.argv.slice(2);
  if (!dirArg) {
    console.error('Usage: node council/apply.mjs <round-dir> [--check]');
    process.exit(2);
  }
  const dir = resolve(dirArg);
  const name = basename(dir);
  const finish = (round, outcome) => {
    writeFileSync(join(dir, 'outcome.json'), JSON.stringify(outcome, null, 2));
    writeFileSync(join(dir, 'README.md'), renderSummary(name, round, outcome));
    console.log(`Outcome: ${outcome.outcome}${outcome.reason ? ` (${outcome.reason})` : ''}`);
    if (outcome.branch) console.log(`Branch: ${outcome.branch} (${outcome.sha}). Review with: git log -p main..${outcome.branch}`);
    console.log(`Summary: ${join(dirArg, 'README.md')}`);
    process.exit(outcome.outcome === 'committed' || outcome.outcome === 'valid' ? 0 : 1);
  };

  let round;
  try {
    round = loadRound(dir);
  } catch (err) {
    return finish(null, { outcome: 'rejected', reason: err.message });
  }
  const plan = planEdits(round.verdict.edits, reader(REPO));
  if (!plan.ok) return finish(round, { outcome: 'rejected', reason: plan.errors.join('; ') });
  if (flag === '--check') return finish(round, { outcome: 'valid', reason: `${plan.files.size} file(s) would change` });

  const base = runChecks(REPO);
  if (!base.ok) return finish(round, { outcome: 'rejected', reason: 'the project does not pass its own checks before the change', failure: base.check.slice(-3000) });

  const branch = `council/${name}`;
  const result = applyAndCommit({
    repo: REPO,
    branch,
    files: plan.files,
    baseline: { tests: base.counts.tests, checksTotal: base.counts.checksTotal },
    message: round.verdict.commitMessage.slice(0, 72),
    body: round.verdict.commitBody,
    trailer: `Proposed by the council (Claude Code subagents: Opus and Sonnet reviewers, Opus judge).\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`,
  });
  if (result.committed) {
    return finish(round, { outcome: 'committed', branch, sha: result.sha, before: base.counts, after: result.result.counts });
  }
  return finish(round, { outcome: 'rejected', reason: result.reason, failure: (result.result.lint + result.result.check).slice(-3000) });
}

if (process.argv[1] === import.meta.filename) main();
