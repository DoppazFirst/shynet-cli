import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { rtdbPush, rtdbDelete, SERVER_TIMESTAMP } from '../src/firebase.js';

function withServer(handler, fn) {
  return new Promise(async (resolve, reject) => {
    const server = http.createServer(handler);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const prev = process.env.SHYNET_FIREBASE_DATABASE_URL;
    process.env.SHYNET_FIREBASE_DATABASE_URL = `http://127.0.0.1:${port}`;
    try { await fn(port); resolve(); } catch (e) { reject(e); } finally {
      await new Promise((r) => server.close(r));
      if (prev === undefined) delete process.env.SHYNET_FIREBASE_DATABASE_URL;
      else process.env.SHYNET_FIREBASE_DATABASE_URL = prev;
    }
  });
}

test('rtdbPush : POST /messages.json, horodatage serveur {".sv":"timestamp"}, renvoie {name}', async () => {
  await withServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      assert.equal(req.method, 'POST');
      assert.ok(req.url.startsWith('/messages.json'), req.url);
      const parsed = JSON.parse(body);
      assert.deepEqual(parsed.timestamp, { '.sv': 'timestamp' });
      assert.equal(parsed.text, 'salut');
      assert.equal(parsed.id, '4242');
      assert.equal(parsed.isAdmin, false);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ name: '-Nabc123' }));
    });
  }, async () => {
    const out = await rtdbPush('messages', {
      text: 'salut', id: '4242', color: '#ae00ff', timestamp: SERVER_TIMESTAMP, type: 'normal', special: 'normal', isAdmin: false,
    });
    assert.equal(out.name, '-Nabc123');
  });
});

test('rtdbDelete : DELETE /messages/<key>.json?auth=...', async () => {
  await withServer((req, res) => {
    assert.equal(req.method, 'DELETE');
    assert.ok(req.url.startsWith('/messages/-Nabc123.json'), req.url);
    assert.ok(req.url.includes('auth=IDTOKEN'), req.url);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('null');
  }, async () => {
    await rtdbDelete('messages/-Nabc123', { auth: 'IDTOKEN' });
  });
});

test('SERVER_TIMESTAMP = { ".sv": "timestamp" }', () => {
  assert.deepEqual(SERVER_TIMESTAMP, { '.sv': 'timestamp' });
});
