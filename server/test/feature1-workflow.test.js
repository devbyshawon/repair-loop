const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startHarness, sample } = require('./helpers/intakeHarness');
const { quotationInput } = require('../src/modules/intake/quotation');

const quote = version => ({ expectedVersion: version, scope: 'Replace damaged connector', warrantyTerms: '90 days on the replaced connector', validUntil: new Date(Date.now() + 86400000).toISOString(),
  items: [{ description: 'Connector', type: 'Part', quantity: 3, unitPrice: 0.1 }, { description: 'Labour', type: 'Labour', quantity: 1, unitPrice: 0.2 }] });

test('quotation totals use cents and reject malformed, fractional and forged financial inputs', () => {
  assert.equal(quotationInput(quote(0)).total, 0.5);
  for (const change of [{ items: [] }, { validUntil: 'invalid' }, { validUntil: new Date(Date.now() - 1000).toISOString() }]) assert.throws(() => quotationInput({ ...quote(0), ...change }));
  for (const field of [{ unitPrice: 0.001 }, { unitPrice: -1 }, { quantity: 1.5 }, { quantity: '2' }, { type: 'Fake' }, { total: 1 }]) {
    const body = quote(0); body.items[0] = { ...body.items[0], ...field };
    assert.throws(() => quotationInput(body));
  }
});

test('full scoped analysis/review/quotation/approval workflow through shared auth (database double)', async t => {
  let providerCalls = 0, mode = 'valid';
  const analyse = async image => {
    providerCalls++; assert.equal(image.mimeType, 'image/png'); assert.ok(image.data.length);
    if (mode === 'failure') throw Object.assign(new Error('Gemini is busy. Previous analysis was kept.'), { status: 503 });
    if (mode === 'invalid') return { suggestions: [{ label: '', confidence: 'high' }] };
    return { suggestions: [{ label: 'Visible connector damage', confidence: 'high' }], model: 'test-model' };
  };
  const { request, create, users, records } = await startHarness(t, { analyse });
  const customerCase = await create('Customer', sample(), true);
  const id = customerCase._id, path = `/${id}`;
  const version = () => records.get(id).__v;
  const mutate = (role, suffix, data, method = 'POST') => request(role, path + suffix, { method, json: data });
  const assertStatus = async (response, expected) => { const body = await response.json(); assert.equal(response.status, expected, JSON.stringify(body)); return body; };

  await t.test('new endpoints reject anonymous/customer analysis, unassigned technicians and forbidden roles', async () => {
    await assertStatus(await mutate(null, '/analyse-image', {}), 401);
    await assertStatus(await mutate('Customer', '/analyse-image', {}), 403);
    await assertStatus(await mutate('Technician2', '/analyse-image', { expectedVersion: version(), photoId: customerCase.conditionPhotos[0]._id }), 404);
    for (const role of ['Inventory Officer', 'Delivery Staff']) {
      for (const suffix of ['/analyse-image', '/quotation', '/quotation/1/respond']) await assertStatus(await mutate(role, suffix, {}), 403);
      await assertStatus(await mutate(role, '/ai-suggestions', {}, 'PATCH'), 403);
    }
    assert.equal(providerCalls, 0);
  });
  await t.test('physical receipt and diagnostic findings are required before any quotation', async () => {
    await assertStatus(await mutate('Manager', '/quotation', quote(version())), 400);
    await assertStatus(await mutate('Admin', '/assignment', { expectedVersion: version(), assignedTechnician: String(users.get('Technician')._id) }, 'PATCH'), 200);
    await assertStatus(await mutate('Technician', '', { expectedVersion: version(), intake: { receivedAt: new Date(Date.now() - 60000).toISOString(), physicalCondition: 'Port scratched' }, diagnosis: { findings: 'Connector bent', recommendedWork: 'Replace connector' } }, 'PATCH'), 200);
  });
  let analysis;
  await t.test('assigned technician analyses a saved photo and customer cannot see unreviewed AI data', async () => {
    analysis = await assertStatus(await mutate('Technician', '/analyse-image', { expectedVersion: version(), photoId: customerCase.conditionPhotos[0]._id }), 200);
    assert.equal(analysis.aiSuggestions[0].decision, 'Pending'); assert.equal(analysis.aiSuggestions[0].reviewed, false);
    assert.ok(analysis.aiAnalysisId); assert.ok(analysis.aiAnalysedAt);
    const customer = await (await request('Customer', path)).json();
    assert.equal(customer.aiSuggestions, undefined); assert.equal(customer.canAnalysePhoto, false);
    await assertStatus(await mutate('Manager', '/quotation', quote(version())), 400);
  });
  await t.test('failed or malformed replacement preserves saved AI observations and review version', async () => {
    const before = version(), oldId = analysis.aiAnalysisId;
    await assertStatus(await mutate('Manager', '/analyse-image', { expectedVersion: before, photoId: customerCase.conditionPhotos[0]._id }), 409);
    mode = 'failure'; await assertStatus(await mutate('Manager', '/analyse-image', { expectedVersion: before, replaceExisting: true, photoId: customerCase.conditionPhotos[0]._id }), 503);
    mode = 'invalid'; await assertStatus(await mutate('Manager', '/analyse-image', { expectedVersion: before, replaceExisting: true, photoId: customerCase.conditionPhotos[0]._id }), 502);
    assert.equal(records.get(id).aiAnalysisId, oldId); assert.equal(version(), before);
    assert.equal(records.get(id).aiSuggestions[0].label, 'Visible connector damage'); mode = 'valid';
  });
  await t.test('review validates analysis identity and observation IDs; stores original text and reviewer', async () => {
    const review = { expectedVersion: version(), analysisId: analysis.aiAnalysisId, suggestions: analysis.aiSuggestions.map(item => ({ _id: item._id, label: 'Connector damage confirmed visually', decision: 'Accepted' })) };
    await assertStatus(await mutate('Technician', '/ai-suggestions', { ...review, analysisId: 'stale' }, 'PATCH'), 409);
    await assertStatus(await mutate('Technician', '/ai-suggestions', { ...review, suggestions: [{ ...review.suggestions[0], _id: 'wrong' }] }, 'PATCH'), 400);
    const saved = await assertStatus(await mutate('Technician', '/ai-suggestions', review, 'PATCH'), 200);
    assert.equal(saved.aiSuggestions[0].originalLabel, 'Visible connector damage');
    assert.equal(saved.aiSuggestions[0].reviewedBy, String(users.get('Technician')._id));
    await assertStatus(await mutate('Technician', '/ai-suggestions', review, 'PATCH'), 409);
  });
  await t.test('only Manager/Admin issue; server calculates totals and locks manual assessment and AI afterward', async () => {
    await assertStatus(await mutate('Technician', '/quotation', quote(version())), 403);
    await assertStatus(await mutate('Customer', '/quotation', quote(version())), 403);
    await assertStatus(await mutate('Manager', '/quotation', { ...quote(version()), total: 0 }), 400);
    await assertStatus(await mutate('Manager', '/quotation', quote(version() - 1)), 409);
    const issued = await assertStatus(await mutate('Manager', '/quotation', quote(version())), 200);
    assert.equal(issued.quotations[0].total, 0.5); assert.equal(issued.quotations[0].version, 1);
    assert.equal(issued.status, 'Awaiting approval'); assert.equal(issued.diagnosis.estimatedParts, 0.3);
    await assertStatus(await mutate('Technician', '', { expectedVersion: version(), diagnosis: { findings: 'Overwrite' } }, 'PATCH'), 409);
    await assertStatus(await mutate('Technician', '/analyse-image', { expectedVersion: version(), photoId: customerCase.conditionPhotos[0]._id }), 409);
  });
  await t.test('only linked customer can accept; another customer, technician or manager cannot impersonate them', async () => {
    const body = { expectedVersion: version(), decision: 'Accepted', reason: 'I approve this scope and price.' };
    await assertStatus(await mutate('Customer2', '/quotation/1/respond', body), 404);
    await assertStatus(await mutate('Technician', '/quotation/1/respond', body), 403);
    await assertStatus(await mutate('Manager', '/quotation/1/respond', { ...body, customerConfirmed: true }), 403);
    const accepted = await assertStatus(await mutate('Customer', '/quotation/1/respond', body), 200);
    assert.equal(accepted.status, 'Approved'); assert.equal(accepted.quotations[0].decisionSource, 'Customer portal');
    assert.equal(accepted.quotations[0].respondedBy, String(users.get('Customer')._id));
    await assertStatus(await mutate('Customer', '/quotation/1/respond', { ...body, expectedVersion: version() }), 409);
  });
  await t.test('revisions retain accepted snapshot, revoke current approval and reject old or expired acceptance', async () => {
    const original = JSON.stringify(records.get(id).quotations[0].items);
    const revised = await assertStatus(await mutate('Manager', '/quotation', { ...quote(version()), scope: 'Different replacement proposal' }), 200);
    assert.equal(revised.status, 'Awaiting approval'); assert.equal(revised.quotations[0].status, 'Accepted'); assert.ok(revised.quotations[0].supersededAt);
    assert.equal(JSON.stringify(records.get(id).quotations[0].items), original);
    await assertStatus(await mutate('Customer', '/quotation/1/respond', { expectedVersion: version(), decision: 'Accepted' }), 409);
    records.get(id).quotations[1].validUntil = new Date(Date.now() - 1000);
    await assertStatus(await mutate('Customer', '/quotation/2/respond', { expectedVersion: version(), decision: 'Accepted' }), 409);
    const rejected = await assertStatus(await mutate('Customer', '/quotation/2/respond', { expectedVersion: version(), decision: 'Rejected', reason: 'Please revise' }), 200);
    assert.equal(rejected.status, 'Quotation rejected');
    await assertStatus(await mutate('Admin', '/quotation', quote(version())), 200);
    const final = await assertStatus(await mutate('Customer', '/quotation/3/respond', { expectedVersion: version(), decision: 'Accepted' }), 200);
    assert.equal(final.status, 'Approved');
  });
  await t.test('walk-in decision requires actual customer confirmation plus note and records the staff actor', async () => {
    const walkIn = await create('Manager');
    const url = `/${walkIn._id}`;
    let v = 0;
    const save = await assertStatus(await request('Manager', url, { method: 'PATCH', json: { expectedVersion: v, intake: { receivedAt: new Date(Date.now() - 1000).toISOString(), physicalCondition: 'Scratched' }, diagnosis: { findings: 'Bent connector' } } }), 200); v = save.__v;
    const issued = await assertStatus(await request('Manager', url + '/quotation', { method: 'POST', json: quote(v) }), 200); v = issued.__v;
    const response = body => request('Manager', url + '/quotation/1/respond', { method: 'POST', json: { expectedVersion: v, decision: 'Accepted', ...body } });
    await assertStatus(await response({ reason: 'Phone confirmation' }), 400);
    await assertStatus(await response({ customerConfirmed: true }), 400);
    const accepted = await assertStatus(await response({ customerConfirmed: true, reason: 'Customer confirmed by phone after hearing the scope, total and warranty.' }), 200);
    assert.equal(accepted.quotations[0].decisionSource, 'Recorded customer confirmation');
    assert.equal(accepted.quotations[0].respondedBy, String(users.get('Manager')._id));
  });
});

test('analysis upload validates images and concurrent reassignment prevents saving provider results', async t => {
  let calls = 0, callback;
  const { request, create, records, users } = await startHarness(t, { analyse: async () => { calls++; if (callback) callback(); return { suggestions: [], model: 'test-model' }; } });
  const record = await create('Customer', sample(), true), id = record._id;
  const assign = await request('Admin', `/${id}/assignment`, { method: 'PATCH', json: { expectedVersion: 0, assignedTechnician: String(users.get('Technician')._id) } });
  assert.equal(assign.status, 200);
  const bad = new FormData(); bad.append('expectedVersion', '1'); bad.append('image', new Blob(['fake'], { type: 'image/png' }), 'fake.png');
  assert.equal((await request('Technician', `/${id}/analyse-image`, { method: 'POST', body: bad })).status, 400);
  assert.equal(calls, 0);
  callback = () => { records.get(id).assignedTechnician = users.get('Technician2')._id; records.get(id).__v++; };
  const denied = await request('Technician', `/${id}/analyse-image`, { method: 'POST', json: { expectedVersion: 1, photoId: record.conditionPhotos[0]._id } });
  assert.equal(denied.status, 404); assert.equal(records.get(id).aiAnalysisId, undefined);
  callback = undefined;
  const { image } = require('./helpers/intakeHarness');
  const body = new FormData(); body.append('expectedVersion', '2'); body.append('image', new Blob([image], { type: 'image/png' }), 'device.png');
  const saved = await request('Technician2', `/${id}/analyse-image`, { method: 'POST', body });
  assert.equal(saved.status, 200);
  const result = await saved.json(); assert.deepEqual(result.aiSuggestions, []); assert.ok(result.aiAnalysedAt); assert.equal(result.aiPhotoId, '');
});
