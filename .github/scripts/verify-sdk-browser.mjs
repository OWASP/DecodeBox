import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { promisify } from 'node:util';

test('a working SDK with an uncaught script error fails the Chromium check', async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/javascript' });
    response.end("globalThis.DecodeBox = { executeOperation: () => 'Hello' }; throw Error('SDK initialization error');");
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/`;
    await assert.rejects(promisify(execFile)(process.execPath, ['scripts/check-sdk-browser.mjs', base]),
      error => error.code === 1 && /Uncaught JavaScript error loading .*SDK initialization error/.test(error.stderr));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
