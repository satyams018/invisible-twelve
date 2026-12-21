// Records docs/demo.mp4 by driving the real game in headless Chrome through
// the DevTools protocol, capturing a frame per step and joining the frames
// with ffmpeg. Every frame is the actual UI; captions are overlaid by the
// script and say so on the first slide.
//
// Usage: npm run serve (in another terminal), then
//        node scripts/record-demo.mjs [http://localhost:8080/]
// Needs Chrome (CHROME_PATH to override) and ffmpeg on PATH.

import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:8080/';
const OUT = resolve(import.meta.dirname, '../docs/demo.mp4');
const CHROME =
  process.env.CHROME_PATH ??
  ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found; set CHROME_PATH');

const W = 1280;
const H = 860;
const PORT = 9300 + Math.floor(Math.random() * 500);
const frames = mkdtempSync(join(tmpdir(), 'twelve-demo-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--window-size=${W},${H}`,
  '--hide-scrollbars',
  '--force-prefers-reduced-motion=0',
  `--user-data-dir=${join(frames, 'profile')}`,
  'about:blank',
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* Chrome still starting */
    }
    await sleep(200);
  }
  throw new Error('Chrome did not open a debugging port');
}

const ws = new WebSocket(await connect());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve: ok, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else ok(msg.result);
  }
});
const send = (method, params = {}) =>
  new Promise((ok, reject) => {
    const id = nextId++;
    pending.set(id, { resolve: ok, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

async function js(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${expr}\n${r.exceptionDetails.exception?.description}`);
  return r.result.value;
}

async function go(path) {
  await send('Page.navigate', { url: new URL(path, BASE).href });
  // Wait until the page has rendered (desk or print sheet), not a fixed delay:
  // the module graph can take longer than a second on a cold start.
  for (let t = 0; t < 100; t++) {
    await sleep(100);
    const ready = await send('Runtime.evaluate', {
      expression: "document.readyState === 'complete' && !!document.querySelector('#desk button, .card, main svg')",
      returnByValue: true,
    }).catch(() => null);
    if (ready?.result?.value) return sleep(300);
  }
  throw new Error(`page did not render: ${path}`);
}

const CAPTION_CSS = `position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99;max-width:1000px;
  background:#ede6d3;color:#16241f;font:600 21px/1.35 'Iowan Old Style',Palatino,Georgia,serif;
  padding:12px 20px;border-radius:4px;box-shadow:0 2px 0 #e8a33c;text-align:center`;

async function caption(text) {
  await js(`(() => { let c = document.getElementById('demo-caption');
    if (!c) { c = document.createElement('div'); c.id = 'demo-caption'; document.body.appendChild(c); }
    c.style.cssText = ${JSON.stringify(CAPTION_CSS)}; c.textContent = ${JSON.stringify(text)}; })()`);
}

const shots = [];
async function snap(seconds, text) {
  if (text) await caption(text);
  await sleep(650); // let card flips finish
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const file = join(frames, `f${String(shots.length).padStart(3, '0')}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  shots.push({ file, seconds });
}

const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
const pickBeam = (label) =>
  js(`[...document.querySelectorAll('.beam-choice')].find(b => b.querySelector('.where').textContent === ${JSON.stringify(label)}).click()`);
const slot = (i, label) =>
  js(`(() => { const s = document.querySelector('[data-slot="${i}"]');
    s.value = [...s.options].find(o => o.textContent.startsWith(${JSON.stringify(label)})).value;
    s.dispatchEvent(new Event('change')); })()`);
const scrollTo = (y) => js(`window.scrollTo(0, ${y})`);

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

// --- the story ---------------------------------------------------------------
await go('./');
await snap(4.5, 'Nine beads in a sealed cube. Every straight line along x, y or z passes through exactly one.');
await click('[data-action="swap"]');
await snap(4.5, 'Swap the object: six beads move, and all 27 readings stay identical.');
await click('[data-world="0"]');
await snap(4.5, 'Twelve arrangements fit those readings. Two of them overlaid: grey beads are shared, six have moved.');

await click('[data-action="start-tour"]');
await pickBeam('(0,0,0) → (0,2,2)');
await snap(5, 'You get three diagonal beams. Before firing, see every reading a beam could give.');
await click('[data-action="fire"]');
await snap(4.5, 'The machine answers 1. It keeps every arrangement that fits: six remain.');
await pickBeam('(0,0,0) → (2,2,2)');
await snap(5, 'Splitting evenly is not enough: 50 beams split these six as evenly as possible, and 14 of them still lose.');
await scrollTo(560);
await snap(4.5, 'Each ruled-out card flips to show the reading that ruled it out.');
await scrollTo(0);
await pickBeam('(0,0,1) → (1,0,0)');
await click('[data-action="fire"]');
await pickBeam('(0,1,1) → (1,1,0)');
await click('[data-action="fire"]');
await snap(4, 'Three shots: 12 → 6 → 3 → 1. The object is D.');

await click('[data-action="reveal"]');
await snap(5, '"Did the machine cheat?" Every elimination, and the last rival it kept alive.');
await click('[data-action="whatif"][data-turn="0"][data-reading="3"]');
await snap(5, 'What if it had answered 3? Your later beams are replayed against fresh, legal answers.');

await go('./#g=v1%3Bclassic%3Bplay%3B000-011-022%3A1%2C000-011-022%3A1%2C000-011-022%3A1');
await snap(5.5, 'A lost game leads with the exact shot where you lost control, and the beam that would still have won.');
await click('[data-action="rewind"]');
await snap(4, 'Rewind to that moment and try the better beam.');

await click('nav [data-action="start-design"]');
await slot(0, '(0,0,0) → (0,2,2)');
await slot(1, '(0,0,1) → (1,0,0)');
await snap(4.5, 'Design an experiment in advance: no pair of beams can separate all twelve.');
await slot(2, '(0,1,1) → (1,1,0)');
await snap(4.5, 'Only 1,992 of 88,560 fixed triples work. Adapting as you go is far more powerful.');

await click('nav [data-action="start-reverse"]');
await click('[data-world="6"]');
await snap(4.5, 'Swap roles: hold a card and the machine asks. Contradictory answers are caught, never "repaired".');

await go('./print.html');
await snap(4.5, 'Print the deck: twelve cards and the machine’s whole strategy as a tree. Play it with no computer.');
await go('./');
await snap(5, 'Every claim is checked twice: 71 tests and an independent brute-force verifier. github.com/satyams018/invisible-twelve');

ws.close();
chrome.kill();

// --- stitch --------------------------------------------------------------------
const list = shots.map((s) => `file '${s.file}'\nduration ${s.seconds}`).join('\n') + `\nfile '${shots.at(-1).file}'\n`;
const listFile = join(frames, 'list.txt');
writeFileSync(listFile, list);
// The concat format needs the last frame listed twice; -t trims the extra
// default-length tail it adds, so the video ends when the last scene does.
const total = shots.reduce((a, s) => a + s.seconds, 0);
execFileSync(
  'ffmpeg',
  ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-t', String(total), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '24', '-movflags', '+faststart', OUT],
  { stdio: 'inherit' },
);
console.log(`wrote ${OUT}: ${shots.length} scenes, ${total.toFixed(1)} s`);
