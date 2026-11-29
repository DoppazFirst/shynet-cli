import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { stream } from '../src/firebase.js';

test('streaming SSE Firebase : put snapshot + put enfant + retrait (data:null)', async () => {
  const snapshot = { k0: { text: 'salut', id: '1234', color: '#ae00ff', timestamp: 1, type: 'normal', special: 'normal', isAdmin: false } };
  const payload =
    'event: put\n' +
    `data: ${JSON.stringify({ path: '/', data: snapshot })}\n\n` +
    'event: put\n' +
    `data: ${JSON.stringify({ path: '/k1', data: { text: 'nouveau', id: '9999', color: '#000000', timestamp: 2, type: 'normal', special: 'normal', isAdmin: false } })}\n\n` +
    'event: put\n' +
    `data: ${JSON.stringify({ path: '/k0', data: null })}\n\n` +
    'event: keep-alive\ndata: null\n\n';

  const server = http.createServer((req, res) => {
    assert.ok(req.url.startsWith('/messages.json'));
    assert.equal(req.headers.accept, 'text/event-stream');
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.write(payload);
    // on laisse le flux ouvert ; le client abortera
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const prevUrl = process.env.SHYNET_FIREBASE_DATABASE_URL;
  process.env.SHYNET_FIREBASE_DATABASE_URL = `http://127.0.0.1:${port}`;

  const events = [];
  const controller = new AbortController();

  await new Promise(async (resolve) => {
    const done = stream('messages', {
      signal: controller.signal,
      onEvent: (evt) => {
        events.push(evt);
        if (events.length >= 3) { controller.abort(); resolve(); }
      },
    });
    // sécurité : ne pas rester bloqué
    const t = setTimeout(() => { controller.abort(); resolve(); }, 5000);
    done.finally(() => { clearTimeout(t); resolve(); });
  });

  controller.abort();
  await new Promise((r) => server.close(r));
  if (prevUrl === undefined) delete process.env.SHYNET_FIREBASE_DATABASE_URL;
  else process.env.SHYNET_FIREBASE_DATABASE_URL = prevUrl;

  const puts = events.filter((e) => e.event === 'put');
  assert.ok(puts.length >= 3, `attendu >=3 put, eu ${JSON.stringify(events.map((e) => e.event))}`);
  assert.equal(puts[0].data.path, '/');
  assert.ok(puts[0].data.data.k0);
  assert.equal(puts[1].data.path, '/k1');
  assert.equal(puts[1].data.data.text, 'nouveau');
  assert.equal(puts[2].data.path, '/k0');
  assert.equal(puts[2].data.data, null); // suppression
});
