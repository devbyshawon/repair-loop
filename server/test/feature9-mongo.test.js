const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const Cases = require('../src/modules/rework/CaseRecord');
const Parts = require('../src/models/Part');
const Movements = require('../src/models/StockMovement');
const { createInventoryService } = require('../src/modules/rework/inventory');
const { ids, tech, part, opened, planBody, w, apply } = require('./helpers/rework-fixtures.cjs');

test('real MongoDB transaction: replay, CAS rollback and competing stock issues', { skip: process.env.RUN_F9_MONGO_TESTS !== '1' }, async t => {
  const uri = process.env.F9_TEST_MONGO_URI;
  assert.ok(uri, 'Set F9_TEST_MONGO_URI to a transaction-capable replica set');
  const dbName = `repairloop_f9_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
  t.after(async () => { assert.equal(mongoose.connection.name, dbName); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
  await Promise.all([Cases.init(), Parts.init(), Movements.init()]);
  const users = { findById: () => ({ session: async () => tech }) };
  const service = createInventoryService({ UserModel: users });
  async function reset(quantity = 3, caseIds = [ids.case]) {
    await Promise.all([Cases.deleteMany({}), Parts.deleteMany({}), Movements.deleteMany({})]);
    await Parts.create({ ...part, description: 'Isolated test stock', reorderLevel: 1, availableQuantity: quantity });
    const records = [];
    for (const id of caseIds) {
      const original = opened();
      const record = apply(original, w.planPatch(original, planBody(original, { requiredParts: [{ partId: ids.part, quantity: 2, reason: 'Correct display failure', cancelled: false }] }), tech, tech, [part]));
      record._id = new mongoose.Types.ObjectId(id);
      record.assignedTechnician = new mongoose.Types.ObjectId(ids.tech);
      record.customerUser = new mongoose.Types.ObjectId(ids.customer);
      await Cases.collection.insertOne(record); records.push(record);
    }
    return records;
  }
  function body(record, operationId) { return { expectedVersion: record.__v, requirementId: record.rework.requiredParts[0].id, quantity: 1, quotationVersion: 1,
    quotationItemIndex: 0, operationId, withinApprovedScope: true, scopeNote: 'Matches approved replacement screen' }; }
  let [record] = await reset();
  const request = body(record, 'mongo-replay-operation');
  const [first, replay] = await Promise.all([service.consume(ids.case, request, tech), service.consume(ids.case, request, tech)]);
  assert.equal(first.__v, replay.__v);
  assert.equal((await Parts.findById(ids.part)).availableQuantity, 2);
  assert.equal(await Movements.countDocuments({ type: 'REPAIR_ISSUE' }), 1);
  assert.equal((await Cases.findById(ids.case).lean()).execution.partsUsed.length, 1);
  [record] = await reset();
  const failingModel = { findOne: (...args) => Cases.findOne(...args), findOneAndUpdate: () => Cases.findOne({ _id: new mongoose.Types.ObjectId() }) };
  const rollback = createInventoryService({ Model: failingModel, UserModel: users });
  await assert.rejects(rollback.consume(ids.case, body(record, 'mongo-rollback-operation'), tech), error => error.status === 409);
  assert.equal((await Parts.findById(ids.part)).availableQuantity, 3);
  assert.equal(await Movements.countDocuments({}), 0);
  const records = await reset(1, [ids.case, '222222222222222222222222']);
  const results = await Promise.allSettled(records.map((row, index) => service.consume(String(row._id), body(row, `mongo-competing-operation-${index}`), tech)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected' && result.reason.status === 409).length, 1);
  assert.equal((await Parts.findById(ids.part)).availableQuantity, 0);
  assert.equal(await Movements.countDocuments({}), 1);
});
