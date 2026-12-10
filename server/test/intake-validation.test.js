const { test } = require('node:test');
const assert = require('node:assert/strict');
const RepairCase = require('../src/modules/intake/RepairCase');
const { intakeFields, intakePhotos } = require('../src/modules/intake/media');
const { assessmentPatch } = require('../src/modules/intake/validation');

const sample = () => ({ customer: { name: ' Farah test ' }, device: {
  category: 'Laptop', brand: 'Dell', model: 'Inspiron 15', reportedFaults: 'Not charging',
  accessories: [' Charger ', 'charger', 'USB cable'],
}, intake: { method: 'Walk-in' } });
const existing = () => ({ status: 'Submitted', __v: 0, intake: { method: 'Walk-in' }, diagnosis: {} });
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3XcAAAAASUVORK5CYII=', 'base64');

test('intake normalizes accessories and requires customer/device/fault information', () => {
  const cleaned = intakeFields(sample());
  assert.equal(cleaned.customer.name, 'Farah test');
  assert.deepEqual(cleaned.device.accessories, ['Charger', 'USB cable']);
  assert.equal(cleaned.status, 'Submitted');
  assert.throws(() => intakeFields({}), /Customer name/);
  const value = sample(); value.device.brand = '';
  assert.throws(() => intakeFields(value), /Device brand/);
  value.device.accessories = Array(21).fill('Cable');
  assert.throws(() => intakeFields(value), /20 accessories/);
});
test('uploads validate signature, type, count, size and sanitize filename', () => {
  const photo = { originalname: '../photos/device.png', buffer: image, mimetype: 'image/png' };
  const saved = intakePhotos([photo])[0];
  assert.equal(saved.filename, 'device.png');
  assert.deepEqual(saved.data, image);
  assert.throws(() => intakePhotos([{ ...photo, buffer: Buffer.from('fake') }]), /matching their file type/);
  assert.throws(() => intakePhotos([{ ...photo, mimetype: 'image/jpeg' }]), /matching their file type/);
  assert.throws(() => intakePhotos(Array(6).fill(photo)), /five/);
  assert.throws(() => intakePhotos([{ ...photo, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) }]), /5 MB/);
  assert.throws(() => intakePhotos(Array(3).fill({ ...photo, buffer: Buffer.alloc(4 * 1024 * 1024) })), /total 10 MB/);
});
test('assessment merges fields, records server time and advances receipt status', () => {
  const record = existing(); record.diagnosis.findings = 'Earlier finding';
  const now = new Date();
  const result = assessmentPatch(record, { expectedVersion: 0, intake: { receivedAt: new Date(now - 1000).toISOString() }, diagnosis: { recommendedWork: 'Replace connector', estimatedParts: 300 } }, now);
  assert.equal(result.status, 'Assessing');
  assert.equal(result.intake.method, 'Walk-in');
  assert.equal(result.diagnosis.findings, 'Earlier finding');
  assert.equal(result.diagnosis.assessedAt, now);
  assert.equal(record.status, 'Submitted');
});
test('receipt cannot be future, removed, or omitted when declaring received', () => {
  assert.throws(() => assessmentPatch(existing(), { expectedVersion: 0, intake: { receivedAt: new Date(Date.now() + 60000).toISOString() } }), /future/);
  assert.throws(() => assessmentPatch({ ...existing(), intake: { receivedAt: new Date() } }, { expectedVersion: 0, intake: { receivedAt: null } }), /cannot be removed/);
  assert.throws(() => assessmentPatch(existing(), { expectedVersion: 0, status: 'Received' }), /physical receipt/);
});
test('stale versions and phase-two or advanced-case edits are rejected', () => {
  assert.throws(() => assessmentPatch(existing(), { expectedVersion: 1, diagnosis: {} }), /Reopen/);
  assert.throws(() => assessmentPatch(existing(), { expectedVersion: 0, execution: {} }), /Unsupported/);
  for (const record of [{ ...existing(), status: 'Approved' }, { ...existing(), quotations: [{ version: 1 }] }]) {
    assert.throws(() => assessmentPatch(record, { expectedVersion: 0, diagnosis: {} }), /read-only/);
  }
});
test('costs must be non-negative finite numbers', () => {
  for (const value of [-1, Infinity, NaN, '300', null]) {
    assert.throws(() => assessmentPatch(existing(), { expectedVersion: 0, diagnosis: { estimatedParts: value } }), /non-negative/);
  }
});
test('unrepairable closure needs receipt and a reason', () => {
  assert.throws(() => assessmentPatch(existing(), { expectedVersion: 0, diagnosis: { unrepairable: true } }), /Reason/);
  assert.throws(() => assessmentPatch(existing(), { expectedVersion: 0, diagnosis: { unrepairable: true, unrepairableReason: 'Board destroyed' } }), /physical receipt/);
  const closed = assessmentPatch(existing(), { expectedVersion: 0, intake: { receivedAt: new Date(Date.now() - 60000).toISOString() }, diagnosis: { unrepairable: true, unrepairableReason: 'Board destroyed' } });
  assert.equal(closed.status, 'Closed - unrepairable');
});
test('Mongoose model generates case/photo IDs and omits photo bytes from JSON', async () => {
  const record = new RepairCase({ ...intakeFields(sample()), conditionPhotos: intakePhotos([{ buffer: image, originalname: 'condition.png', mimetype: 'image/png' }]) });
  await record.validate();
  assert.match(record.caseNumber, /^RL-\d{4}-[A-F0-9]{8}$/);
  assert.ok(record.conditionPhotos[0]._id);
  assert.equal(record.toJSON().conditionPhotos[0].data, undefined);
  assert.deepEqual(Buffer.from(record.conditionPhotos[0].data), image);
});
test('authenticated HTTP multipart intake returns photo bytes and rejects stale updates (model double)', async t => {
  const { startHarness, sample, image } = require('./helpers/intakeHarness');
  const { request, create } = await startHarness(t);
  const created = await create('Manager', sample(), true);
  assert.equal(created.conditionPhotos[0].data, undefined);
  const photo = await request('Manager', `/${created._id}/photos/${created.conditionPhotos[0]._id}`);
  assert.equal(photo.status, 200);
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), image);
  const body = { expectedVersion: 0, diagnosis: { findings: 'Loose connector' } };
  assert.equal((await request('Manager', `/${created._id}`, { method: 'PATCH', json: body })).status, 200);
  assert.equal((await request('Manager', `/${created._id}`, { method: 'PATCH', json: body })).status, 409);
  assert.equal((await request('Manager', '/not-an-id')).status, 400);
  assert.equal((await request('Manager', '', { method: 'POST', json: {} })).status, 400);
});
