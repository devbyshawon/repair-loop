const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analysePhoto } = require('../src/services/geminiService');
const image = { mimeType: 'image/png', data: Buffer.from('test-image') };
const env = { GEMINI_API_KEY: 'unit-test-placeholder-not-a-real-key' };
const success = suggestions => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'not output' }, { text: JSON.stringify({ suggestions }) }] } }] }) });
const observation = { label: 'Visible scratch', confidence: 'high' };

test('Gemini REST sends validated schema and key in header; observations start unreviewed', async () => {
  const result = await analysePhoto(image, { env, fetchRequest: async (url, options) => {
    assert.ok(!url.includes(env.GEMINI_API_KEY)); assert.equal(options.headers['x-goog-api-key'], env.GEMINI_API_KEY);
    const body = JSON.parse(options.body); assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.ok(body.generationConfig.responseSchema); assert.equal(body.contents[0].parts[1].inlineData.mimeType, 'image/png');
    return success([observation]);
  } });
  assert.equal(result.suggestions[0].originalLabel, observation.label); assert.equal(result.suggestions[0].reviewed, false);
});
test('transient busy responses are retried with bounded backoff', async () => {
  let calls = 0; const waits = [];
  const result = await analysePhoto(image, { env, wait: async ms => waits.push(ms), fetchRequest: async () => ++calls < 3 ? { ok: false, status: 503 } : success([]) });
  assert.equal(calls, 3); assert.equal(waits.length, 2); assert.ok(waits[1] > waits[0]); assert.deepEqual(result.suggestions, []);
});
test('key/model/access errors are not retried and do not leak provider response', async () => {
  let calls = 0;
  await assert.rejects(analysePhoto(image, { env, fetchRequest: async () => { calls++; return { ok: false, status: 403, json: async () => ({ secret: env.GEMINI_API_KEY }) }; } }), error => error.status === 502 && !error.message.includes(env.GEMINI_API_KEY));
  assert.equal(calls, 1);
  await assert.rejects(analysePhoto(image, { env: {}, fetchRequest: async () => { throw new Error('should not run'); } }), error => error.status === 503);
});
test('invalid JSON/schema, blocked or incomplete responses are not successful analyses', async () => {
  for (const response of [success([{ label: '', confidence: 'high' }]), success([{ label: 'Scratch', confidence: 'made-up' }]), { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{}' }] } }] }) }, { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json' }] } }] }) }]) {
    await assert.rejects(analysePhoto(image, { env, fetchRequest: async () => response }), error => error.status === 502);
  }
});
test('repeated network failures end after three attempts with a retryable message', async () => {
  let calls = 0;
  await assert.rejects(analysePhoto(image, { env, wait: async () => {}, fetchRequest: async () => { calls++; throw new Error('secret provider failure'); } }), error => error.status === 503 && !error.message.includes('secret provider failure'));
  assert.equal(calls, 3);
});
