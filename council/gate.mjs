// The safety gate. Plain code, no model calls: it decides whether a judge's
// edits may be committed. Edits are applied in a separate git worktree on a
// new branch, never in the working copy, and kept only if lint, every test
// and the independent verifier pass without the suite getting smaller.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { dirname, join, normalize, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';

/** Paths the judge may change. Anything else (CI, package files, the council itself, secrets) is refused. */
const ALLOWED = [/^core\/[\w-]+\.js$/, /^ui\/[\w-]+\.(js|css)$/, /^test\/[\w-]+\.test\.js$/, /^verify\/[\w-]+\.mjs$/, /^docs\/[\w-]+\.md$/, /^(README\.md|index\.html|print\.html)$/];
const MAX_EDITS = 12;
const MAX_CHANGED_CHARS = 20000;

export function checkPath(path) {
  if (typeof path !== 'string' || !path || isAbsolute(path)) return 'path must be relative';
  const clean = normalize(path);
  if (clean !== path || clean.startsWith('..')) return 'path must be normalised and stay inside the repository';
  if (!ALLOWED.some((re) => re.test(path))) return `path ${path} is outside what the council may edit`;
  return null;
}

/**
 * Check every edit against the files as they will be when it applies.
 * `read(path)` returns current content or null if the file does not exist.
 * Returns { ok, files: Map(path -> new content), errors }.
 */
export function planEdits(edits, read) {
  const errors = [];
  const files = new Map();
  if (!Array.isArray(edits) || edits.length === 0) return { ok: false, files, errors: ['no edits'] };
  if (edits.length > MAX_EDITS) errors.push(`too many edits (${edits.length} > ${MAX_EDITS})`);
  let changed = 0;
  edits.forEach((edit, i) => {
    const where = `edit ${i + 1} (${edit.path})`;
    const bad = checkPath(edit.path);
    if (bad) return errors.push(`${where}: ${bad}`);
    const current = files.has(edit.path) ? files.get(edit.path) : read(edit.path);
    changed += edit.replace.length + edit.find.length;
    if (edit.find === '') {
      if (current !== null) return errors.push(`${where}: empty find creates a file, but the file exists`);
      return files.set(edit.path, edit.replace);
    }
    if (current === null) return errors.push(`${where}: file does not exist`);
    const count = current.split(edit.find).length - 1;
    if (count !== 1) return errors.push(`${where}: find text occurs ${count} times, must be exactly once`);
    files.set(edit.path, current.replace(edit.find, () => edit.replace));
  });
  if (changed > MAX_CHANGED_CHARS) errors.push(`change too large (${changed} characters > ${MAX_CHANGED_CHARS})`);
  for (const [path, text] of files) {
    if (/\b(test|it|describe)\.(skip|todo|only)\b|\{\s*skip:\s*true/.test(text) && path.startsWith('test/')) {
      errors.push(`${path}: skipping or focusing tests is not allowed`);
    }
  }
  return { ok: errors.length === 0, files, errors };
}

/** Pull "tests N" and "N/M checks passed" out of the check output. */
export function parseCounts(output) {
  const tests = /(?:ℹ|#) tests (\d+)/.exec(output);
  const fails = /(?:ℹ|#) fail (\d+)/.exec(output);
  const checks = /(\d+)\/(\d+) checks passed/.exec(output);
  return {
    tests: tests ? Number(tests[1]) : null,
    failed: fails ? Number(fails[1]) : null,
    checksPassed: checks ? Number(checks[1]) : null,
    checksTotal: checks ? Number(checks[2]) : null,
  };
}

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 300000 });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** Run lint + tests + verifier in `cwd` and return counts and output. */
export function runChecks(cwd) {
  const lint = sh('npm', ['run', '--silent', 'lint'], cwd);
  const check = sh('npm', ['run', '--silent', 'check'], cwd);
  return { ok: lint.ok && check.ok, lint: lint.out, check: check.out, counts: parseCounts(check.out) };
}

/**
 * Apply the planned files on a new branch in a temporary worktree, run the
 * checks, and commit there only if they pass and nothing got smaller than
 * `baseline`. The worktree is always removed; a failed branch is deleted.
 */
export function applyAndCommit({ repo, branch, files, baseline, message, body, trailer }) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  const dir = join(tmpdir(), `council-${Date.now()}`);
  git('worktree', 'add', '-q', '-b', branch, dir, 'HEAD');
  try {
    // The worktree shares node_modules with the main checkout (dev tools only).
    if (existsSync(join(repo, 'node_modules'))) symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'), 'dir');
    for (const [path, text] of files) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const result = runChecks(dir);
    const shrank =
      result.counts.tests === null ||
      result.counts.tests < baseline.tests ||
      (result.counts.checksTotal ?? 0) < baseline.checksTotal;
    if (!result.ok || shrank) {
      return { committed: false, reason: !result.ok ? 'checks failed' : 'test or verifier count went down', result };
    }
    execFileSync('git', ['add', '--', ...files.keys()], { cwd: dir });
    execFileSync('git', ['commit', '-q', '-m', message, '-m', body, '-m', trailer], { cwd: dir });
    return { committed: true, sha: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim(), result };
  } finally {
    rmSync(join(dir, 'node_modules'), { force: true });
    git('worktree', 'remove', '--force', dir);
    const kept = spawnSync('git', ['rev-list', '--count', `HEAD..${branch}`], { cwd: repo, encoding: 'utf8' }).stdout.trim();
    if (kept === '0') spawnSync('git', ['branch', '-D', branch], { cwd: repo });
  }
}

/** Read a repository file, or null if it does not exist. */
export function reader(repo) {
  return (path) => (existsSync(join(repo, path)) ? readFileSync(join(repo, path), 'utf8') : null);
}
