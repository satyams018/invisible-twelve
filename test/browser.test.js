// End-to-end smoke test: serve the site and load real pages in headless
// Chrome, then inspect the rendered DOM. Skips (and says so) when Chrome is
// not installed, so the core suite still runs anywhere.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);
const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const chrome = CANDIDATES.find((p) => existsSync(p));
const PORT = 8000 + Math.floor(Math.random() * 900);
let server;

async function dom(path) {
  const { stdout } = await run(
    chrome,
    ['--headless=new', '--disable-gpu', '--no-sandbox', '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${PORT}/${path}`],
    { timeout: 30000, maxBuffer: 10 * 1024 * 1024 },
  );
  return stdout;
}

before(async () => {
  if (!chrome) return;
  server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => d.toString().includes('http://') && resolve());
    server.on('error', reject);
    setTimeout(() => reject(new Error('server did not start')), 5000);
  });
});

after(() => server?.kill());

const opts = { skip: chrome ? false : 'Chrome not found; set CHROME_PATH to run browser tests' };

test('the intro renders the cube, the desk and twelve cards', opts, async () => {
  const html = await dom('');
  assert.match(html, /Twelve different objects/);
  assert.equal((html.match(/class="card /g) ?? []).length, 12);
  assert.match(html, /<svg class="cube/);
});

test('a shared winning game replays to the reveal with eleven cards ruled out', opts, async () => {
  const html = await dom('#g=v1%3Bclassic%3Bplay%3B000-011-022%3A1%2C001-100%3A0%2C011-110%3A0');
  assert.match(html, /Every answer fit/);
  assert.equal((html.match(/class="card gone/g) ?? []).length, 11);
  assert.match(html, /What if it read 3\?/);
});

test('a tampered link is refused with a clear message, not replayed', opts, async () => {
  const html = await dom('#g=v1%3Bclassic%3Bplay%3B000-011-022%3A3%2C001-100%3A2');
  assert.match(html, /That link could not be replayed: No arrangement fits all of these readings/);
  assert.match(html, /Twelve different objects/);
});

test('a reverse link draws the beam the machine is asking about on the cube', opts, async () => {
  const html = await dom('#g=v1%3Bclassic%3Breverse%3B000-011-022%3A1');
  assert.match(html, /Beam 2: /);
  assert.equal((html.match(/class="beam preview"/g) ?? []).length, 1);
  assert.match(html, /U undoes the last answer/);
});

test('the print deck renders twelve cards and the playbook', opts, async () => {
  const html = await dom('print.html');
  assert.equal((html.match(/class="card"/g) ?? []).length, 12);
  assert.match(html, /The machine's playbook/);
  assert.equal((html.match(/The card is <strong>/g) ?? []).length, 12);
});
