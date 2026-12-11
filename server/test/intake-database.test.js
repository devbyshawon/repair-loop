const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { randomBytes } = require('node:crypto');
const User = require('../src/models/User');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createIntakeRouter } = require('../src/modules/intake/routes');
const RepairCase = require('../src/modules/intake/RepairCase');
const { intakeFields, intakePhotos } = require('../src/modules/intake/media');
const { assessmentPatch } = require('../src/modules/intake/validation');

let database, server, base, token;
const oldSecret = process.env.JWT_SECRET;
const example = () => ({
  customer: { name: 'Intake test customer', email: '', phone: '01000000000' },
  device: { category: 'Laptop', brand: 'Dell', model: 'Inspiron 15', reportedFaults: 'Does not charge', accessories: ['Charger', 'charger', 'USB cable'] },
  intake: { method: 'Walk-in' },
});
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3XcAAAAASUVORK5CYII=', 'base64');
before(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await RepairCase.init();
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const manager = await User.create({ fullName: 'Database test manager', email: 'manager@example.test', role: 'Manager', authProvider: 'google', googleId: 'database-test-manager', acceptedTerms: true });
  token = jwt.sign({ id: String(manager._id) }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const app = express();
  app.use(express.json());
  app.use('/api/cases', createIntakeRouter(RepairCase, User, { analyse: async () => ({ suggestions: [{ label: 'Visible scratch', confidence: 'high' }], model: 'database-test-double' }) }));
  app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/cases`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
  if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret;
});
const json = async (path = '', options = {}) => {
  const response = await fetch(base + path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  return { status: response.status, body: await response.json() };
};
const patch = (id, body) => json('/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('multipart intake persists accessories and photo bytes after database reconnect; assessment saves and rejects stale writes', async () => {
  const form = new FormData();
  form.set('case', JSON.stringify(example()));
  form.set('photos', new Blob([image], { type: 'image/png' }), 'condition.png');
  const created = await json('', { method: 'POST', body: form });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.device.accessories, ['Charger', 'USB cable']);
  const { _id: id } = created.body;
  const photoId = created.body.conditionPhotos[0]._id;
  assert.equal(created.body.conditionPhotos[0].data, undefined);
  await mongoose.disconnect();
  await mongoose.connect(database.getUri());
  const reopened = await json('/' + id);
  assert.equal(reopened.status, 200);
  assert.deepEqual(reopened.body.device.accessories, ['Charger', 'USB cable']);
  assert.equal(reopened.body.conditionPhotos[0]._id, photoId);
  const photo = await fetch(`${base}/${id}/photos/${photoId}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), image);
  const update = { expectedVersion: reopened.body.__v,
    intake: { receivedAt: new Date(Date.now() - 60000).toISOString(), physicalCondition: 'Scratched case' },
    diagnosis: { findings: 'Loose connector', estimatedParts: 300, estimatedLabour: 200 } };
  const saved = await patch(id, update);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.status, 'Assessing');
  const fresh = await json('/' + id);
  assert.equal(fresh.body.diagnosis.findings, 'Loose connector');
  assert.equal(fresh.body.intake.physicalCondition, 'Scratched case');
  assert.equal((await patch(id, update)).status, 409);
  assert.equal((await patch(id, { expectedVersion: fresh.body.__v, intake: { receivedAt: null } })).status, 400);
  assert.equal((await patch(id, { expectedVersion: fresh.body.__v, diagnosis: { estimatedParts: -1 } })).status, 400);
  const missingPhoto = await fetch(`${base}/${id}/photos/${new mongoose.Types.ObjectId()}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(missingPhoto.status, 404);
});

test('invalid intake, IDs, fake images and unsupported phase-two updates are rejected', async () => {
  assert.equal((await json('/not-an-id')).status, 400);
  assert.equal((await json('/' + new mongoose.Types.ObjectId())).status, 404);
  const invalid = await json('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(invalid.status, 400);
  assert.throws(() => intakeFields({ ...example(), device: { ...example().device, accessories: Array(21).fill('Cable') } }), /20 accessories/);
  assert.throws(() => intakePhotos([{ buffer: Buffer.from('fake'), mimetype: 'image/png' }]), /matching their file type/);
  const form = new FormData(); form.set('case', '{broken');
  assert.equal((await json('', { method: 'POST', body: form })).status, 400);
  const record = { status: 'Assessing', __v: 0, intake: { receivedAt: new Date() }, diagnosis: {} };
  assert.throws(() => assessmentPatch(record, { expectedVersion: 0, execution: {} }), /Unsupported/);
  assert.throws(() => assessmentPatch({ ...record, quotations: [{ version: 1 }] }, { expectedVersion: 0, diagnosis: {} }), /read-only/);
  assert.throws(() => assessmentPatch(record, { expectedVersion: 0, intake: { receivedAt: new Date(Date.now() + 60000).toISOString() } }), /future/);
});

test('pre-quotation unrepairable closure requires receipt and reason and becomes read-only', async () => {
  const created = await json('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(example()) });
  const id = created.body._id;
  assert.equal((await patch(id, { expectedVersion: 0, diagnosis: { unrepairable: true } })).status, 400);
  assert.equal((await patch(id, { expectedVersion: 0, diagnosis: { unrepairable: true, unrepairableReason: 'Board destroyed' } })).status, 400);
  const closed = await patch(id, { expectedVersion: 0, intake: { receivedAt: new Date(Date.now() - 60000).toISOString() }, diagnosis: { unrepairable: true, unrepairableReason: 'Board destroyed' } });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.status, 'Closed - unrepairable');
  assert.equal((await patch(id, { expectedVersion: closed.body.__v, diagnosis: { findings: 'Change closed case' } })).status, 409);
});

test('older approved records retain quotation and execution data and cannot be edited by this phase', async () => {
  const fields = intakeFields(example());
  const old = await RepairCase.collection.insertOne({ ...fields, status: 'Approved', __v: 0,
    quotations: [{ version: 1, status: 'Accepted' }], execution: { progress: 25, tasks: [{ title: 'Existing task' }] } });
  const result = await patch(String(old.insertedId), { expectedVersion: 0, diagnosis: { findings: 'Overwrite' } });
  assert.equal(result.status, 409);
  const retained = await RepairCase.collection.findOne({ _id: old.insertedId });
  assert.equal(retained.execution.progress, 25);
  assert.equal(retained.quotations[0].status, 'Accepted');
});


test('AI review, typed quotation history and customer approval survive MongoDB reconnect', async () => {
  const customer = await User.create({ fullName: 'Quotation test customer', email: 'quotation.customer@example.test', role: 'Customer', authProvider: 'google', googleId: 'quotation-test-customer', acceptedTerms: true, isEmailVerified: true });
  const created = await json('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...example(), customerUser: String(customer._id) }) });
  assert.equal(created.status, 201);
  const id = created.body._id;
  const receipt = await patch(id, { expectedVersion: created.body.__v, intake: { receivedAt: new Date(Date.now() - 60000).toISOString(), physicalCondition: 'Scratched' }, diagnosis: { findings: 'Loose connector' } });
  assert.equal(receipt.status, 200);
  const body = new FormData(); body.append('expectedVersion', receipt.body.__v); body.append('image', new Blob([image], { type: 'image/png' }), 'condition.png');
  const analysis = await json('/' + id + '/analyse-image', { method: 'POST', body });
  assert.equal(analysis.status, 200);
  const reviewed = await json('/' + id + '/ai-suggestions', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: analysis.body.__v, analysisId: analysis.body.aiAnalysisId, suggestions: analysis.body.aiSuggestions.map(item => ({ _id: item._id, label: 'Scratch confirmed', decision: 'Accepted' })) }) });
  assert.equal(reviewed.status, 200);
  const issued = await json('/' + id + '/quotation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: reviewed.body.__v, scope: 'Replace connector', warrantyTerms: '90 days on connector', validUntil: new Date(Date.now() + 86400000).toISOString(), items: [{ description: 'Connector', type: 'Part', quantity: 1, unitPrice: 300 }] }) });
  assert.equal(issued.status, 200);
  const customerToken = jwt.sign({ id: String(customer._id) }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const accepted = await fetch(`${base}/${id}/quotation/1/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` }, body: JSON.stringify({ expectedVersion: issued.body.__v, decision: 'Accepted' }) });
  assert.equal(accepted.status, 200);
  await mongoose.disconnect(); await mongoose.connect(database.getUri());
  const reopened = await json('/' + id);
  assert.equal(reopened.body.status, 'Approved');
  assert.equal(reopened.body.aiSuggestions[0].originalLabel, 'Visible scratch');
  assert.equal(reopened.body.aiSuggestions[0].label, 'Scratch confirmed');
  assert.equal(reopened.body.quotations[0].status, 'Accepted');
  assert.equal(reopened.body.quotations[0].respondedBy, String(customer._id));
  const first = await RepairCase.findById(id), stale = await RepairCase.findById(id);
  first.aiModel = 'concurrency-test'; await first.save();
  stale.aiModel = 'stale-write'; await assert.rejects(stale.save(), error => error.name === 'VersionError');
});
