// The council's gate and plumbing, tested without any model calls.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkPath, planEdits, parseCounts, applyAndCommit } from '../council/gate.mjs';
import { Review, Verdict, scoresInRange } from '../council/schemas.mjs';
import { loadRound, renderSummary } from '../council/apply.mjs';

test('the judge may only edit game code, tests and docs', () => {
  for (const ok of ['core/worlds.js', 'ui/app.js', 'ui/style.css', 'test/x.test.js', 'verify/independent.mjs', 'docs/decisions.md', 'README.md', 'index.html', 'print.html']) {
    assert.equal(checkPath(ok), null, ok);
  }
  for (const bad of ['package.json', '.github/workflows/ci.yml', 'council/apply.mjs', '.claude/skills/council/SKILL.md', '.env', 'LICENSE', '../x.js', '/etc/passwd', 'core/../package.json', 'scripts/serve.mjs', 'test/helper.js', '']) {
    assert.notEqual(checkPath(bad), null, bad);
  }
});

test('planEdits applies exact, unique replacements in order', () => {
  const files = { 'core/a.js': 'one\ntwo\nthree\n' };
  const read = (p) => files[p] ?? null;
  const plan = planEdits(
    [
      { path: 'core/a.js', find: 'two', replace: '2' },
      { path: 'core/a.js', find: '2\nthree', replace: '2\n3' }, // sees the first edit
      { path: 'test/new.test.js', find: '', replace: 'new file' },
    ],
    read,
  );
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.files.get('core/a.js'), 'one\n2\n3\n');
  assert.equal(plan.files.get('test/new.test.js'), 'new file');
});

test('planEdits keeps $ patterns literal in replacements', () => {
  const plan = planEdits([{ path: 'core/a.js', find: 'x', replace: '$& and $1' }], () => 'x');
  assert.equal(plan.files.get('core/a.js'), '$& and $1');
});

test('planEdits rejects ambiguous, missing, unsafe and test-weakening edits', () => {
  const read = (p) => ({ 'core/a.js': 'aa', 'test/t.test.js': "test('x', () => {})" })[p] ?? null;
  const cases = [
    [[{ path: 'core/a.js', find: 'a', replace: 'b' }], /occurs 2 times/],
    [[{ path: 'core/a.js', find: 'zz', replace: 'b' }], /occurs 0 times/],
    [[{ path: 'core/missing.js', find: 'a', replace: 'b' }], /does not exist/],
    [[{ path: 'core/a.js', find: '', replace: 'b' }], /file exists/],
    [[{ path: 'package.json', find: '', replace: '{}' }], /outside/],
    [[{ path: 'test/t.test.js', find: "test('x'", replace: "test.skip('x'" }], /skipping/],
    [[], /no edits/],
    [Array.from({ length: 13 }, (_, i) => ({ path: `docs/n${i}.md`, find: '', replace: 'x' })), /too many/],
    [[{ path: 'docs/big.md', find: '', replace: 'x'.repeat(20001) }], /too large/],
  ];
  for (const [edits, pattern] of cases) {
    const plan = planEdits(edits, read);
    assert.equal(plan.ok, false);
    assert.match(plan.errors.join('\n'), pattern);
  }
});

test('parseCounts reads both test reporters and the verifier line', () => {
  assert.deepEqual(parseCounts('ℹ tests 47\nℹ fail 0\n10/10 checks passed in 500 ms'), { tests: 47, failed: 0, checksPassed: 10, checksTotal: 10 });
  assert.deepEqual(parseCounts('# tests 12\n# fail 1'), { tests: 12, failed: 1, checksPassed: null, checksTotal: null });
});

test('scores outside 0-10 are caught, and well-formed reviews and verdicts parse', () => {
  const proposal = { id: 'p', title: 't', criterion: 'quality', rationale: 'r', files: ['core/a.js'], size: 'small' };
  const scores = { functionality: 8, mastery: 8, quality: 9, innovation: 8 };
  assert.ok(Review.safeParse({ scores, strongest: 's', weakest: 'w', proposals: [proposal] }).success);
  assert.equal(scoresInRange({ scores }), true);
  assert.equal(scoresInRange({ scores: { ...scores, quality: 11 } }), false);
  assert.equal(scoresInRange({ scores: { ...scores, mastery: -1 } }), false);
  assert.ok(Verdict.safeParse({ chosen: ['p'], reasoning: 'r', edits: [{ path: 'core/a.js', find: 'a', replace: 'b' }], commitMessage: 'feat: x', commitBody: 'y' }).success);
});

function roundDir(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'round-test-'));
  const scores = { functionality: 8, mastery: 8, quality: 9, innovation: 8 };
  const review = { scores, strongest: 's', weakest: 'w', proposals: [{ id: 'p', title: 't', criterion: 'quality', rationale: 'r', files: ['core/a.js'], size: 'small' }] };
  const debate = { critiques: [{ proposalId: 'p', verdict: 'keep', reason: 'r' }], missed: 'none' };
  const verdict = { chosen: ['p'], reasoning: 'r', edits: [{ path: 'core/a.js', find: 'a', replace: 'b' }], commitMessage: 'feat: x', commitBody: 'y' };
  const files = { 'review-a.json': review, 'review-b.json': review, 'debate-a.json': debate, 'debate-b.json': debate, 'verdict.json': verdict, ...overrides };
  for (const [name, data] of Object.entries(files)) {
    if (data !== undefined) writeFileSync(join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
  }
  return dir;
}

test('loadRound accepts a complete round written by the subagents', () => {
  const round = loadRound(roundDir());
  assert.equal(round.verdict.commitMessage, 'feat: x');
  assert.equal(round.debate.aOnB.critiques[0].verdict, 'keep');
});

test('loadRound names the file and the problem when a round is broken', () => {
  assert.throws(() => loadRound(roundDir({ 'verdict.json': undefined })), /verdict\.json is missing/);
  assert.throws(() => loadRound(roundDir({ 'debate-b.json': '{not json' })), /debate-b\.json is not valid JSON/);
  assert.throws(() => loadRound(roundDir({ 'verdict.json': { chosen: [] } })), /verdict\.json does not match.*edits/);
  const bad = { scores: { functionality: 12, mastery: 8, quality: 9, innovation: 8 }, strongest: 's', weakest: 'w', proposals: [] };
  assert.throws(() => loadRound(roundDir({ 'review-b.json': bad })), /review-b\.json has a score outside/);
});

test('renderSummary produces a readable record, even when the round never loaded', () => {
  assert.match(renderSummary('t', null, { outcome: 'rejected', reason: 'verdict.json is missing' }), /Outcome: \*\*rejected\*\* \(verdict\.json is missing\)/);
  const md = renderSummary('t', loadRound(roundDir()), { outcome: 'committed', branch: 'council/t', sha: 'abc1234' });
  assert.match(md, /branch `council\/t` \(abc1234\)/);
  assert.match(md, /Chosen: p/);
});

// --- the gate end to end, in a throwaway repository -----------------------------

function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'gate-test-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'gate@test.invalid');
  git('config', 'user.name', 'Gate Test');
  mkdirSync(join(dir, 'core'));
  writeFileSync(join(dir, 'core/a.js'), 'export const a = 1;\n');
  // A stand-in for lint + tests: fails if the code contains BAD.
  writeFileSync(
    join(dir, 'check.mjs'),
    "import { readFileSync } from 'node:fs';\nconst bad = readFileSync('core/a.js', 'utf8').includes('BAD');\nconsole.log('ℹ tests 3');\nconsole.log((bad ? 0 : 1) + '/1 checks passed');\nprocess.exit(bad ? 1 : 0);\n",
  );
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ type: 'module', scripts: { lint: 'node -e 0', check: 'node check.mjs' } }));
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  return { dir, git };
}

test('the gate commits a passing change on its own branch and leaves main alone', () => {
  const { dir, git } = scratchRepo();
  const files = new Map([['core/a.js', 'export const a = 2;\n']]);
  const r = applyAndCommit({ repo: dir, branch: 'council/ok', files, baseline: { tests: 3, checksTotal: 1 }, message: 'feat: two', body: 'b', trailer: 't' });
  assert.equal(r.committed, true);
  assert.equal(git('show', 'council/ok:core/a.js'), 'export const a = 2;');
  assert.equal(readFileSync(join(dir, 'core/a.js'), 'utf8'), 'export const a = 1;\n');
  assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(git('worktree', 'list').split('\n').length, 1);
});

test('the gate discards a failing change and deletes its branch', () => {
  const { dir, git } = scratchRepo();
  const files = new Map([['core/a.js', 'BAD\n']]);
  const r = applyAndCommit({ repo: dir, branch: 'council/bad', files, baseline: { tests: 3, checksTotal: 1 }, message: 'feat: bad', body: 'b', trailer: 't' });
  assert.equal(r.committed, false);
  assert.equal(r.reason, 'checks failed');
  assert.equal(git('branch', '--list', 'council/bad'), '');
  assert.equal(git('worktree', 'list').split('\n').length, 1);
});

test('the gate refuses a change that shrinks the test suite, even if it passes', () => {
  const { dir } = scratchRepo();
  const files = new Map([['core/a.js', 'export const a = 3;\n']]);
  const r = applyAndCommit({ repo: dir, branch: 'council/shrink', files, baseline: { tests: 5, checksTotal: 1 }, message: 'feat: x', body: 'b', trailer: 't' });
  assert.equal(r.committed, false);
  assert.match(r.reason, /count went down/);
});
