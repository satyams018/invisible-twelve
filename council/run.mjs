#!/usr/bin/env node
// The LLM council: two reviewers, one debate round, one judge, one gate.
//
//   node council/run.mjs            run a round; passing changes are committed
//                                   to a new council/<time> branch
//   node council/run.mjs --dry-run  stop after the verdict; change nothing
//
// Credentials: `ant auth login`, or ANTHROPIC_API_KEY in the environment
// (see .env.example). Every round writes council/logs/<time>.{json,md}.

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { Review, Debate, Verdict, scoresInRange } from './schemas.mjs';
import { planEdits, applyAndCommit, runChecks, reader } from './gate.mjs';

const REPO = resolve(import.meta.dirname, '..');
const LOGS = join(REPO, 'council', 'logs');
const DRY = process.argv.includes('--dry-run');

export const MEMBERS = {
  a: { name: 'Reviewer A', model: 'claude-opus-5-5' },
  b: { name: 'Reviewer B', model: 'claude-sonnet-5-5' },
  judge: { name: 'Judge', model: 'claude-opus-5-5' },
};
// Per million tokens: [input, output]. Cache reads 0.1x input, writes 1.25x.
const PRICES = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10] };

const CONTEXT_FILES = /^(core|ui|verify|test|scripts)\/[\w.-]+\.(m?js|css)$|^(README\.md|index\.html|print\.html|package\.json|docs\/[\w-]+\.md)$/;

// --- context -----------------------------------------------------------------

function git(...args) {
  return execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
}

export function repositorySnapshot() {
  const files = git('ls-files').split('\n').filter((p) => CONTEXT_FILES.test(p));
  return files.map((p) => `=== ${p} ===\n${readFileSync(join(REPO, p), 'utf8')}`).join('\n\n');
}

/** What earlier rounds chose and whether it landed, so the council doesn't repeat itself. */
function history() {
  if (!existsSync(LOGS)) return 'No earlier rounds.';
  const rounds = readdirSync(LOGS)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .slice(-5)
    .map((f) => JSON.parse(readFileSync(join(LOGS, f), 'utf8')));
  if (!rounds.length) return 'No earlier rounds.';
  return rounds
    .map((r) => `- ${r.startedAt}: ${r.verdict?.commitMessage ?? '(no verdict)'} -> ${r.outcome}${r.reason ? ` (${r.reason})` : ''}`)
    .join('\n');
}

const SYSTEM = `You sit on a review council for a contest entry. The project is "The Invisible Twelve", a browser deduction game (vanilla ES modules, no build) entered in the Freestyle lane of Code Olympics Winter 2026. Your job is to raise its score against the judging criteria below, which real human judges will apply.

${readFileSync(join(REPO, 'council', 'criteria.md'), 'utf8')}

How the council works: two reviewers independently score the project and propose improvements, then critique each other's proposals, then a judge picks what to ship and writes exact edits. A program then applies the edits on a separate branch and keeps them only if lint, every test and the independent verifier pass and no tests are removed. A person reviews the branch before merging.

Standards for every member:
- Ground every claim in the code you are given. Quote file paths. Do not invent features, numbers or results.
- Prefer changes a judge would notice within three minutes of use, or that remove a real risk of losing points.
- Keep changes small, readable and explainable by a student in an interview. Match the existing style.
- Every behaviour change needs a test. Never weaken, skip or delete tests.
- Do not touch package.json, CI, the council, licences or secrets. Edits may only touch core/, ui/, test/, verify/, docs/*.md, README.md, index.html and print.html.`;

// --- model calls ---------------------------------------------------------------

let client = null; // created on first use, so tests can import this module without credentials
const usage = [];

async function ask(member, schema, contextText, instruction) {
  client ??= new Anthropic();
  const response = await client.beta.messages.parse({
    model: member.model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'high', format: betaZodOutputFormat(schema) },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          // Same bytes for every call to a model this round, so it is cached once.
          { type: 'text', text: `Repository snapshot:\n\n${contextText}`, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: instruction },
        ],
      },
    ],
  });
  usage.push({ role: member.name, model: response.model, ...response.usage });
  if (response.stop_reason === 'refusal') throw new Error(`${member.name} declined: ${response.stop_details?.explanation ?? 'no reason given'}`);
  if (response.stop_reason === 'max_tokens') throw new Error(`${member.name} ran out of output tokens`);
  if (!response.parsed_output) throw new Error(`${member.name} returned output that did not match the schema`);
  return response.parsed_output;
}

function cost() {
  let total = 0;
  for (const u of usage) {
    const [inp, out] = PRICES[u.model] ?? PRICES['claude-opus-5-5'];
    total +=
      ((u.input_tokens ?? 0) * inp +
        (u.cache_creation_input_tokens ?? 0) * inp * 1.25 +
        (u.cache_read_input_tokens ?? 0) * inp * 0.1 +
        (u.output_tokens ?? 0) * out) /
      1e6;
  }
  return Math.round(total * 100) / 100;
}

// --- the round -------------------------------------------------------------------

async function main() {
  const startedAt = new Date().toISOString().replace(/[:.]/g, '-');
  const log = { startedAt, members: MEMBERS, dryRun: DRY };
  mkdirSync(LOGS, { recursive: true });
  const save = () => {
    log.usage = usage;
    log.estimatedCostUsd = cost();
    writeFileSync(join(LOGS, `${startedAt}.json`), JSON.stringify(log, null, 2));
    writeFileSync(join(LOGS, `${startedAt}.md`), renderLog(log));
  };

  if (git('status', '--porcelain', '--untracked-files=no')) {
    console.warn('Note: uncommitted changes are ignored. The council works from the last commit.');
  }

  console.log('Running the checks for a baseline...');
  const base = runChecks(REPO);
  if (!base.ok) throw new Error(`The project does not pass its own checks right now. Fix that first.\n${base.check.slice(-2000)}`);
  log.baseline = base.counts;

  const context = `${repositorySnapshot()}\n\n=== result of npm run check ===\n${base.check.slice(-3000)}\n\n=== earlier council rounds ===\n${history()}`;

  console.log('Reviewers are reading the project...');
  const reviewPrompt = (who) =>
    `You are ${who}. Score the project on each criterion (0-10, where the field's best scores around 9) and propose two to four concrete improvements that would raise the weighted score most. Do not repeat a change an earlier round already shipped.`;
  const [ra, rb] = await Promise.all([
    ask(MEMBERS.a, Review, context, reviewPrompt(MEMBERS.a.name)),
    ask(MEMBERS.b, Review, context, reviewPrompt(MEMBERS.b.name)),
  ]);
  for (const [who, rev] of [[MEMBERS.a.name, ra], [MEMBERS.b.name, rb]]) {
    if (!scoresInRange(rev)) throw new Error(`${who} gave a score outside 0-10`);
  }
  log.reviews = { a: ra, b: rb };

  console.log('Reviewers are critiquing each other...');
  const debatePrompt = (who, other, theirs) =>
    `You are ${who}. Here is ${other}'s review:\n${JSON.stringify(theirs, null, 2)}\n\nFor each of their proposals, say keep, revise or drop, with a reason grounded in the code and the criteria. Be willing to disagree. Then name the most important thing they missed.`;
  const [da, db] = await Promise.all([
    ask(MEMBERS.a, Debate, context, debatePrompt(MEMBERS.a.name, MEMBERS.b.name, rb)),
    ask(MEMBERS.b, Debate, context, debatePrompt(MEMBERS.b.name, MEMBERS.a.name, ra)),
  ]);
  log.debate = { aOnB: da, bOnA: db };
  save();

  console.log('The judge is deciding...');
  const judgePrompt = `You are the Judge. Reviews and debate:\n${JSON.stringify({ reviewA: ra, reviewB: rb, aCritiquesB: da, bCritiquesA: db }, null, 2)}

Choose the proposal(s) that most raise the weighted score at the lowest risk: one, or two if both are small and unrelated. Weigh the debate; a proposal both reviewers would drop should not be chosen. Then write the exact edits. Each "find" must be copied character for character from the snapshot and occur exactly once in its file. Include a test for every behaviour change. Keep the total change under about 150 lines.`;
  let verdict = await ask(MEMBERS.judge, Verdict, context, judgePrompt);
  log.verdict = verdict;

  // One chance to fix edits that do not apply cleanly.
  let plan = planEdits(verdict.edits, reader(REPO));
  if (!plan.ok) {
    console.log(`Edits did not apply (${plan.errors.length} problems); asking the judge once to fix them...`);
    verdict = await ask(MEMBERS.judge, Verdict, context, `${judgePrompt}\n\nYour previous edits could not be applied:\n${plan.errors.join('\n')}\n\nPrevious verdict:\n${JSON.stringify(verdict, null, 2)}\n\nReturn a corrected verdict.`);
    log.verdict = verdict;
    plan = planEdits(verdict.edits, reader(REPO));
  }
  if (!plan.ok) {
    Object.assign(log, { outcome: 'rejected', reason: plan.errors.join('; ') });
    save();
    return report(log);
  }
  if (DRY) {
    Object.assign(log, { outcome: 'dry-run', reason: 'stopped before applying' });
    save();
    return report(log);
  }

  console.log('Applying on a new branch and running every check...');
  const branch = `council/${startedAt.slice(0, 16)}`;
  const trailer = `Proposed by the council (${MEMBERS.a.model}, ${MEMBERS.b.model}; judge ${MEMBERS.judge.model}).\nLog: council/logs/${startedAt}.md`;
  const result = applyAndCommit({
    repo: REPO,
    branch,
    files: plan.files,
    baseline: { tests: base.counts.tests, checksTotal: base.counts.checksTotal },
    message: verdict.commitMessage.slice(0, 72),
    body: verdict.commitBody,
    trailer,
  });
  if (result.committed) Object.assign(log, { outcome: 'committed', branch, sha: result.sha, after: result.result.counts });
  else Object.assign(log, { outcome: 'rejected', reason: result.reason, failure: (result.result.lint + result.result.check).slice(-3000) });
  save();
  report(log);
}

function report(log) {
  console.log(`\nOutcome: ${log.outcome}${log.reason ? ` (${log.reason})` : ''}`);
  if (log.branch) console.log(`Branch: ${log.branch} (${log.sha}). Review with: git log -p main..${log.branch}`);
  console.log(`Estimated cost: $${log.estimatedCostUsd}. Log: council/logs/${log.startedAt}.md`);
}

export function renderLog(log) {
  const r = (x) => (x ? `${x.functionality} / ${x.mastery} / ${x.quality} / ${x.innovation}` : '');
  const proposals = (rev) => (rev?.proposals ?? []).map((p) => `- **${p.id}** (${p.criterion}, ${p.size}): ${p.title}. ${p.rationale}`).join('\n');
  const critiques = (d) => (d?.critiques ?? []).map((c) => `- ${c.proposalId}: **${c.verdict}**. ${c.reason}`).join('\n');
  return `# Council round ${log.startedAt}

Outcome: **${log.outcome ?? 'in progress'}**${log.reason ? ` (${log.reason})` : ''}${log.branch ? `, branch \`${log.branch}\` (${log.sha})` : ''}
Estimated cost: $${log.estimatedCostUsd ?? '?'}

## Scores (functionality / mastery / quality / innovation)
- ${MEMBERS.a.name} (${MEMBERS.a.model}): ${r(log.reviews?.a?.scores)}
- ${MEMBERS.b.name} (${MEMBERS.b.model}): ${r(log.reviews?.b?.scores)}

## ${MEMBERS.a.name}
Strongest: ${log.reviews?.a?.strongest ?? ''}
Weakest: ${log.reviews?.a?.weakest ?? ''}

${proposals(log.reviews?.a)}

## ${MEMBERS.b.name}
Strongest: ${log.reviews?.b?.strongest ?? ''}
Weakest: ${log.reviews?.b?.weakest ?? ''}

${proposals(log.reviews?.b)}

## Debate
A on B's proposals:
${critiques(log.debate?.aOnB)}
Missed by B: ${log.debate?.aOnB?.missed ?? ''}

B on A's proposals:
${critiques(log.debate?.bOnA)}
Missed by A: ${log.debate?.bOnA?.missed ?? ''}

## Verdict
Chosen: ${(log.verdict?.chosen ?? []).join(', ')}

${log.verdict?.reasoning ?? ''}

Commit: \`${log.verdict?.commitMessage ?? ''}\`
Files: ${[...new Set((log.verdict?.edits ?? []).map((e) => e.path))].join(', ')}
${log.failure ? `\n## Why it was rejected\n\`\`\`\n${log.failure}\n\`\`\`\n` : ''}`;
}

if (process.argv[1] === import.meta.filename) {
  main().catch((err) => {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('No valid Claude API credentials. Run `ant auth login`, or set ANTHROPIC_API_KEY (see .env.example).');
    } else if (err instanceof Anthropic.RateLimitError) {
      console.error('Rate limited by the API. Try again in a minute.');
    } else if (err instanceof Anthropic.APIError) {
      console.error(`API error ${err.status}: ${err.message}`);
    } else {
      console.error(err.message);
    }
    process.exit(1);
  });
}
