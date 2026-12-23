// Runs the real streaming functions of src/api/api.ts against a local server.
// Part of `npm run build`: a stream that cannot be read must not go live.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const limit = { timeout: 10_000 };
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
let backend;
let vite;
let api;

before(async () => {
  backend = http.createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const send = (event) => response.write(`data: ${JSON.stringify(event)}\n\n`);

    if (request.url.endsWith('/start-coaching/stream')) {
      send({ type: 'step' });
      await pause();
      send({ type: 'completed', session: { id: 's1' } });
    } else if (request.url.endsWith('/messages/stream')) {
      send({ type: 'round_started' });
      await pause();
      send({ type: 'completed' });
    } else {
      const { text } = JSON.parse(body);
      send({ type: 'parsed' });
      await pause();
      if (text === 'drop') return response.destroy();
      if (text === 'hang') return;
      // One event arrives in two pieces, cut in the middle of the "ü".
      const item = Buffer.from(`data: ${JSON.stringify({ type: 'item', name: 'Müsli' })}\n\n`);
      const cut = item.indexOf(0xc3) + 1;
      response.write(item.subarray(0, cut));
      await pause();
      response.write(item.subarray(cut));
      send({ type: 'done' });
    }
    response.end();
  });
  await new Promise((resolve) => backend.listen(0, '127.0.0.1', resolve));

  // The build sets the live address here; the tests must only ever reach the local server.
  process.env.VITE_API_URL = `http://127.0.0.1:${backend.address().port}`;
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  vite = await createServer({
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  api = await vite.ssrLoadModule('/src/api/api.ts');
  assert.equal(api.apiUrl(''), process.env.VITE_API_URL);
}, limit);

after(async () => {
  await vite?.close();
  backend?.closeAllConnections();
  backend?.close();
});

test('food by text delivers every event', limit, async () => {
  const events = [];
  await api.streamSmartTrack({ text: 'Müsli' }, (event) => events.push(event));
  assert.deepEqual(events, [{ type: 'parsed' }, { type: 'item', name: 'Müsli' }, { type: 'done' }]);
});

test('coach chat delivers every event', limit, async () => {
  const types = [];
  await api.streamChatMessage('c1', 'Hallo', (event) => types.push(event.type));
  assert.deepEqual(types, ['round_started', 'completed']);
});

test('session preparation returns the session', limit, async () => {
  const types = [];
  const session = await api.streamForgeSessionStartCoaching('s1', (event) => types.push(event.type));
  assert.deepEqual(types, ['step', 'completed']);
  assert.equal(session.id, 's1');
});

test('a dropped connection keeps earlier events and gets the German message', limit, async () => {
  const types = [];
  await assert.rejects(
    api.streamSmartTrack({ text: 'drop' }, (event) => types.push(event.type)),
    /Die Verbindung ist abgebrochen/,
  );
  assert.deepEqual(types, ['parsed']);
});

test('a cancel stays an AbortError', limit, async () => {
  const controller = new AbortController();
  await assert.rejects(
    api.streamSmartTrack({ text: 'hang' }, () => controller.abort(), controller.signal),
    { name: 'AbortError' },
  );
});
