// The local static server (npm run serve) must survive bad requests and
// never serve files outside the project.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';

const PORT = 20000 + Math.floor(Math.random() * 20000);

// Raw request so the path is sent exactly as written (fetch would normalise it).
function get(path) {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: PORT, path }, (res) => {
      res.resume();
      res.on('end', () => ok(res.statusCode));
    });
    req.on('error', fail);
    req.end();
  });
}

test('the static server rejects bad paths and keeps running', async (t) => {
  const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) } });
  t.after(() => server.kill());
  await new Promise((ok) => server.stdout.once('data', ok));

  assert.equal(await get('/'), 200);
  assert.equal(await get('/%E0%A4%A'), 400); // malformed escape used to crash the process
  assert.equal(await get('/../../etc/passwd'), 404); // URL parsing clamps '..' at the root: looks for <project>/etc/passwd
  assert.equal(await get('/..%2f..%2fetc/passwd'), 404); // encoded slashes still resolve inside the project
  assert.equal(await get('/core/worlds.js'), 200); // still alive after the bad requests
});
