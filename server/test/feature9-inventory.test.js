const { test } = require('node:test');
const assert = require('node:assert/strict');
const f = require('./helpers/rework-fixtures.cjs');
const { input, replay, approvedLine, prepareIssue, createInventoryService } = require('../src/modules/rework/inventory');
const { w, ids, admin, tech, part, apply, opened, planBody } = f;
function recordWithPart() { const record = opened(); return apply(record, w.planPatch(record, planBody(record, { requiredParts: [{ partId: ids.part, quantity: 2, reason: 'Replace failed assembly', cancelled: false }] }), tech, tech, [part])); }
function request(record) { return { expectedVersion: record.__v, requirementId: record.rework.requiredParts[0].id, quantity: 1, quotationVersion: 1, quotationItemIndex: 0, operationId: 'test-stock-operation-1', scopeNote: 'Compatible replacement within accepted screen scope', withinApprovedScope: true }; }
const fails = (fn, status) => assert.throws(fn, error => error.status === status);

test('rejects spoofed actors, prices, movement ids, invalid numbers and unconfirmed scope', () => {
  const body = request(recordWithPart());
  for (const patch of [{ quantity: -1 }, { quantity: 0.5 }, { operationId: 'bad' }, { withinApprovedScope: false }, { recordedBy: ids.admin }, { unitCost: 0 }, { movementId: 'fake' }]) fails(() => input({ ...body, ...patch }), 400);
});
test('issue checks real stock and compatibility and does not mutate original record', () => {
  const record = recordWithPart(), body = request(record), snapshot = structuredClone(record);
  for (const changed of [{ ...part, availableQuantity: 0 }, { ...part, compatibleModels: ['M10'] }, { ...part, unitCost: -1 }]) fails(() => prepareIssue(record, body, tech, tech, changed), 409);
  const patch = prepareIssue(record, body, tech, tech, part);
  assert.deepEqual(record, snapshot);
  assert.equal(patch.execution.partsUsed[0].unitCost, 300);
  assert.equal(patch.execution.partsUsed[0].consumedBy, ids.tech);
  assert.equal(patch.execution.partsUsed[0].reworkId, record.rework.id);
  assert.equal(patch.rework.revision, record.rework.revision + 1);
});
test('both F5 consumption and earlier quotation versions count against approval', () => {
  const record = recordWithPart(), body = request(record);
  record.execution.partsUsed = [{ partId: ids.part, quantity: 2, quotationVersion: 1, quotationItemIndex: 0, approvedDescription: 'Screen' }];
  fails(() => approvedLine(record, body, ids.part), 409);
  record.quotations.push({ ...record.quotations[0], version: 2 });
  fails(() => approvedLine(record, { ...body, quotationVersion: 2 }, ids.part), 409);
  record.quotations[1].items = [{ ...record.quotations[1].items[0], quantity: 3 }];
  assert.equal(approvedLine(record, { ...body, quotationVersion: 2 }, ids.part).quantity, 3);
  record.quotations[1].items[0].type = 'Labour';
  fails(() => approvedLine(record, { ...body, quotationVersion: 2 }, ids.part), 409);
});
test('consumption cannot exceed requirement and retries compare the exact saved operation', () => {
  const record = recordWithPart(), body = request(record);
  const saved = apply(record, prepareIssue(record, body, tech, tech, part));
  assert.equal(replay(saved, body), true);
  fails(() => replay(saved, { ...body, quantity: 2 }), 409);
  fails(() => prepareIssue(saved, { ...body, expectedVersion: saved.__v, quantity: 2, operationId: 'another-operation' }, tech, tech, part), 409);
  assert.equal(w.consumed(saved, body.requirementId), 1);
});
function transactionalFixture() {
  const state = { record: recordWithPart(), part: structuredClone(part), movements: [], failCAS: false, sessionsEnded: 0 };
  const query = get => ({ select() { return this; }, session() { return this; }, lean: async () => get(), then(resolve, reject) { return Promise.resolve(get()).then(resolve, reject); } });
  const scoped = filter => String(filter._id) === ids.case && (!filter.assignedTechnician || String(filter.assignedTechnician) === state.record.assignedTechnician) && (!filter.customerUser || String(filter.customerUser) === ids.customer);
  const Model = { findOne: filter => query(() => scoped(filter) ? structuredClone(state.record) : null), findOneAndUpdate: (filter, update) => query(() => {
    if (state.failCAS || !scoped(filter) || filter.__v !== state.record.__v) return null;
    state.record = { ...state.record, ...structuredClone(update.$set), __v: state.record.__v + 1 }; return structuredClone(state.record);
  }) };
  const service = createInventoryService({ Model, UserModel: { findById: id => query(() => String(id) === ids.tech ? tech : null) },
    PartModel: { findById: id => query(() => String(id) === ids.part ? structuredClone(state.part) : null) }, ensureIndexes: async () => {},
    startSession: async () => ({ withTransaction: async fn => {
      const before = structuredClone(state);
      try { await fn(); } catch (error) { Object.assign(state, before); throw error; }
    }, endSession: async () => { state.sessionsEnded++; } }),
    applyMovement: async data => { state.part.availableQuantity -= data.quantity; const movement = { _id: 'movement-1', ...data }; state.movements.push(movement); return { movement }; },
  });
  return { state, service };
}
test('transaction contract: stock, movement, case cost and idempotent retry are coordinated', async () => {
  const { state, service } = transactionalFixture(), body = request(state.record);
  let result = await service.consume(ids.case, body, tech);
  assert.equal(state.part.availableQuantity, 2); assert.equal(state.movements.length, 1);
  assert.equal(result.execution.partsUsed[0].movementId, 'movement-1');
  assert.equal(state.movements[0].operationKey, `f9:${ids.case}:${body.operationId}`);
  state.record.status = 'Repair unsuccessful'; state.record.rework.state = 'Closed';
  result = await service.consume(ids.case, body, tech);
  assert.equal(result.rework.state, 'Closed'); assert.equal(state.part.availableQuantity, 2); assert.equal(state.movements.length, 1);
  await assert.rejects(service.consume(ids.case, { ...body, quantity: 2 }, tech), error => error.status === 409);
});
test('transaction contract: a failed case CAS rolls back stock and movement; reassigned user cannot replay', async () => {
  const { state, service } = transactionalFixture(), body = request(state.record), version = state.record.__v;
  state.failCAS = true;
  await assert.rejects(service.consume(ids.case, body, tech), error => error.status === 409);
  assert.equal(state.part.availableQuantity, 3); assert.equal(state.movements.length, 0); assert.equal(state.record.__v, version);
  state.failCAS = false; await service.consume(ids.case, body, tech);
  state.record.assignedTechnician = ids.otherTech;
  await assert.rejects(service.consume(ids.case, body, tech), error => error.status === 404);
  assert.equal(state.part.availableQuantity, 2);
});
