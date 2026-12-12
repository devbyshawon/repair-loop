// Optional real transaction tests. Never use the application database: a fresh
// random test database is selected explicitly and only that database is dropped.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const Cases = require('../src/modules/execution/CaseRecord');
const User = require('../src/models/User');
const Part = require('../src/models/Part');
const Movement = require('../src/models/StockMovement');
const { createPartsService } = require('../src/modules/execution/parts');
const enabled = process.env.RUN_F5_MONGO_TESTS === '1';

test('real replica-set transaction, idempotency, rollback and competing consumption', { skip: !enabled, timeout: 120000 }, async t => {
  const uri = process.env.F5_TEST_MONGO_URI || process.env.MONGO_URI;
  assert.ok(uri, 'Supply a transaction-capable test server URI privately.');
  const dbName = `repairloop_f5_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    assert.ok(dbName.startsWith('repairloop_f5_test_'));
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.ok(hello.setName || hello.msg === 'isdbgrid', 'This test requires replica-set transactions.');
  await Promise.all([Cases.init(), Part.init(), Movement.init(), User.init()]);
  const tech = await User.create({ fullName: 'F5 Test Technician', email: 'tech@f5.example.test', role: 'Technician', authProvider: 'google', acceptedTerms: true, isActive: true });
  async function fixture(quantity = 3) {
    const part = await Part.create({ partCode: `T-${randomUUID()}`, name: 'Screen', description: 'Isolated test part', compatibleModels: ['Samsung Galaxy A52'], availableQuantity: quantity, unitCost: 500, reorderLevel: 1 });
    const record = await Cases.create({ caseNumber: `TEST-${randomUUID()}`, assignedTechnician: tech._id, device: { brand: 'Samsung', model: 'Galaxy A52' }, intake: { receivedAt: new Date('2025-01-01') }, status: 'Approved', quotations: [{ version: 1, status: 'Accepted', scope: 'Screen replacement', items: [{ type: 'Part', description: 'Screen', quantity: 3 }] }] });
    return { part, record };
  }
  const body = (f, operationId = randomUUID()) => ({ expectedVersion: 0, partId: String(f.part._id), quantity: 1, operationId, quotationVersion: 1, quotationItemIndex: 0, withinApprovedScope: true, scopeNote: 'Screen for accepted replacement' });
  const service = createPartsService();
  await t.test('real movement/case/stock commit once and retry returns committed record', async () => {
    const f = await fixture(), request = body(f);
    await service.consume(String(f.record._id), request, tech);
    await service.consume(String(f.record._id), request, tech);
    assert.equal((await Part.findById(f.part._id)).availableQuantity, 2);
    assert.equal(await Movement.countDocuments({ reference: String(f.record._id) }), 1);
    const saved = await Cases.findById(f.record._id); assert.equal(saved.execution.partsUsed.length, 1); assert.equal(saved.__v, 1);
  });
  await t.test('case-write failure rolls back the real shared stock service and movement', async () => {
    const f = await fixture();
    const failing = createPartsService({ Model: { findOne: Cases.findOne.bind(Cases), findOneAndUpdate: () => ({ select() { return this; }, lean: async () => null }) } });
    await assert.rejects(failing.consume(String(f.record._id), body(f), tech), error => error.status === 409);
    assert.equal((await Part.findById(f.part._id)).availableQuantity, 3);
    assert.equal(await Movement.countDocuments({ reference: String(f.record._id) }), 0);
  });
  await t.test('concurrent same-key requests create one real stock issue', async () => {
    const f = await fixture(), request = body(f);
    await Promise.all([service.consume(String(f.record._id), request, tech), service.consume(String(f.record._id), request, tech)]);
    assert.equal((await Part.findById(f.part._id)).availableQuantity, 2);
    assert.equal(await Movement.countDocuments({ reference: String(f.record._id) }), 1);
  });
  await t.test('competing cases cannot both consume the last stock unit', async () => {
    const a = await fixture(1), b = await fixture(); b.part = a.part;
    const results = await Promise.allSettled([service.consume(String(a.record._id), body(a), tech), service.consume(String(b.record._id), body(b), tech)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal((await Part.findById(a.part._id)).availableQuantity, 0);
    assert.equal(await Movement.countDocuments({ part: a.part._id }), 1);
  });
});
