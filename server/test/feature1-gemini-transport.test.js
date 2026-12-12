const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { geminiRequest } = require('../src/modules/intake/geminiTransport');
const url = 'https://generativelanguage.googleapis.com/v1beta/models/test:generateContent';

function fixture(status, send) {
  const req = new EventEmitter();
  const response = new EventEmitter();
  response.statusCode = status;
  response.resume = () => { response.drained = true; };
  response.destroy = () => { response.destroyed = true; };
  req.destroy = error => { req.destroyed = true; if (error) queueMicrotask(() => req.emit('error', error)); };
  return { req, response, request: (target, options, callback) => {
    req.target = target; req.options = options;
    req.end = body => { req.body = body; queueMicrotask(() => { callback(response); send?.(response); }); };
    return req;
  } };
}

test('Google-only HTTPS transport uses explicit IPv4 and preserves body/header', async () => {
  const f = fixture(200, res => { res.emit('data', Buffer.from('{"ok":true}')); res.emit('end'); });
  const result = await geminiRequest(url, { method: 'POST', body: 'photo', headers: { 'x-goog-api-key': 'placeholder' } }, f);
  assert.equal(f.req.options.family, 4);
  assert.equal(f.req.options.autoSelectFamily, false);
  assert.equal(f.req.options.headers['Content-Length'], 5);
  assert.equal(f.req.options.headers['x-goog-api-key'], 'placeholder');
  assert.equal(f.req.body, 'photo');
  assert.deepEqual(await result.json(), { ok: true });
  assert.equal(result.status, 200);
});
test('rejects credentials, foreign hosts and non-HTTPS before sending', async () => {
  for (const address of ['http://generativelanguage.googleapis.com/', 'https://example.com/', 'https://key@generativelanguage.googleapis.com/']) {
    await assert.rejects(geminiRequest(address, {}, { request: () => assert.fail('must not send') }));
  }
});
test('discards provider error payloads and preserves retry status', async () => {
  const f = fixture(503, res => res.emit('error', new Error('private provider body')));
  const result = await geminiRequest(url, {}, f);
  assert.deepEqual(result, { status: 503, ok: false });
  assert.equal(f.response.drained, true);
});
test('abort interrupts a pending request', async () => {
  const controller = new AbortController();
  const f = fixture(200);
  const pending = geminiRequest(url, { signal: controller.signal }, f);
  controller.abort(new Error('deadline'));
  await assert.rejects(pending, /deadline/);
  assert.equal(f.req.destroyed, true);
});
test('bounds provider responses and rejects interrupted bodies', async () => {
  const f = fixture(200, res => res.emit('data', Buffer.alloc(1024 * 1024 + 1)));
  await assert.rejects(geminiRequest(url, {}, f), /too large/);
  assert.equal(f.req.destroyed, true);
  const interrupted = fixture(200, res => res.emit('aborted'));
  await assert.rejects(geminiRequest(url, {}, interrupted), /interrupted/);
});
