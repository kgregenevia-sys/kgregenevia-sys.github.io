// Test strumieniowania z atrapą serwera w formatach SSE trzech dostawców (bez prawdziwych kluczy).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { streamChat, setBaseUrl } from '../src/providers.js';

function mock(handler) {
  return new Promise((res) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => res({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}
const sse = (res, events) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of events) res.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`); res.end(); };

test('Gemini SSE', async () => {
  let seen;
  const { srv, url } = await mock((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { seen = { path: req.url, key: req.headers['x-goog-api-key'], body: JSON.parse(b) }; sse(res, [
    { candidates: [{ content: { parts: [{ text: 'Cześć ' }] } }] },
    { candidates: [{ content: { parts: [{ text: 'Michał.' }] } }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 4 } }]); }); });
  setBaseUrl('gemini', url);
  const deltas = [];
  const r = await streamChat({ provider: 'gemini', model: 'gemini-x', key: 'K', system: 'SYS', messages: [{ role: 'user', content: 'hej' }, { role: 'assistant', content: 'a' }], onDelta: (d) => deltas.push(d) });
  srv.close();
  assert.equal(r.text, 'Cześć Michał.');
  assert.deepEqual(deltas, ['Cześć ', 'Michał.']);
  assert.deepEqual(r.usage, { input: 120, output: 4 });
  assert.equal(seen.path, '/v1beta/models/gemini-x:streamGenerateContent?alt=sse');
  assert.equal(seen.key, 'K');
  assert.equal(seen.body.systemInstruction.parts[0].text, 'SYS');
  assert.equal(seen.body.contents[1].role, 'model');
});

test('OpenAI SSE + usage', async () => {
  const { srv, url } = await mock((req, res) => sse(res, [
    { choices: [{ delta: { content: 'Ok' } }] }, { choices: [{ delta: { content: ', jasne.' } }] },
    { choices: [], usage: { prompt_tokens: 50, completion_tokens: 3 } }, '[DONE]']));
  setBaseUrl('openai', url);
  const r = await streamChat({ provider: 'openai', model: 'm', key: 'K', system: 's', messages: [{ role: 'user', content: 'x' }] });
  srv.close();
  assert.equal(r.text, 'Ok, jasne.');
  assert.deepEqual(r.usage, { input: 50, output: 3 });
});

test('Anthropic SSE', async () => {
  let headers;
  const { srv, url } = await mock((req, res) => { headers = req.headers; sse(res, [
    { type: 'message_start', message: { usage: { input_tokens: 77 } } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Tak.' } },
    { type: 'message_delta', usage: { output_tokens: 2 } }, { type: 'message_stop' }]); });
  setBaseUrl('anthropic', url);
  const r = await streamChat({ provider: 'anthropic', model: 'm', key: 'K', system: 's', messages: [{ role: 'user', content: 'x' }] });
  srv.close();
  assert.equal(r.text, 'Tak.');
  assert.deepEqual(r.usage, { input: 77, output: 2 });
  assert.equal(headers['anthropic-dangerous-direct-browser-access'], 'true');
});

test('błąd 429 jest oznaczony jako ponawialny (przełączenie dostawcy)', async () => {
  const { srv, url } = await mock((req, res) => { res.writeHead(429); res.end('quota'); });
  setBaseUrl('gemini', url);
  await assert.rejects(streamChat({ provider: 'gemini', model: 'm', key: 'K', system: 's', messages: [{ role: 'user', content: 'x' }] }), (e) => e.retryable === true && e.status === 429);
  srv.close();
});
