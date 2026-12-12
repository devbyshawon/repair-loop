const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPartsService, compatibleWith, requestInput } = require('../src/modules/execution/parts');
const ids = { case: '111111111111111111111111', tech: '222222222222222222222222', other: '333333333333333333333333', part: '444444444444444444444444' };
const tech = { _id: ids.tech, fullName: 'Technician A', role: 'Technician', isActive: true };
function record() { return { _id: ids.case, __v: 0, caseNumber: 'RL-PARTS', status: 'In repair', assignedTechnician: ids.tech, intake: { receivedAt: '2025-01-01' }, device: { brand: 'Samsung', model: 'Galaxy A52' }, quotations: [{ version: 1, status: 'Accepted', scope: 'Replace screen', items: [{ type: 'Part', description: 'Replacement screen', quantity: 2 }, { type: 'Labour', quantity: 1 }] }], execution: { tasks: [], progress: 20 } }; }
const part = () => ({ _id: ids.part, partCode: 'SCREEN-TEST', name: 'Screen', compatibleModels: ['Samsung Galaxy A52'], availableQuantity: 3, unitCost: 1200 });
function body(overrides = {}) { return { expectedVersion: 0, partId: ids.part, quantity: 1, operationId: 'consume-test-0001', quotationVersion: 1, quotationItemIndex: 0, withinApprovedScope: true, scopeNote: 'Replacement screen matches the accepted line', ...overrides }; }
const copy = value => structuredClone(value);
class Q {
  constructor(fn) { this.fn = fn; } select() { return this; } session(s) { this.s = s; return this; } sort() { return this; } skip() { return this; } limit() { return this; } lean() { return Promise.resolve(this.fn(this.s)); } then(a, b) { return this.lean().then(a, b); }
}
function fixture() {
  let state = { record: record(), part: part(), movements: [] }, casFails = false, throwsAfterMovement = false, user = tech;
  let queue = Promise.resolve(), transactionCount = 0, movementCalls = 0;
  const matches = (r, filter) => Object.entries(filter).every(([key, value]) => value && typeof value === 'object' && '$exists' in value ? (key in r) === value.$exists : String(r[key]) === String(value));
  const Model = {
    findOne: filter => new Q(() => matches(state.record, filter) ? copy(state.record) : null),
    findOneAndUpdate: (filter, update, options) => new Q(session => {
      assert.ok(options.session?.inTransaction()); assert.equal(session, undefined); // Session is passed in options, as in the real query.
      if (casFails || !matches(state.record, filter)) return null;
      Object.assign(state.record, copy(update.$set)); state.record.__v++; return copy(state.record);
    }),
  };
  const Parts = { findById: id => new Q(() => id === ids.part ? copy(state.part) : null), find: () => new Q(() => [copy(state.part)]), countDocuments: async () => 1 };
  const Users = { findById: () => new Q(() => user) };
  const startSession = async () => {
    let active = false;
    const session = { inTransaction: () => active, endSession: async () => {}, withTransaction: async callback => {
      const beforeQueue = queue; let release; queue = new Promise(resolve => { release = resolve; }); await beforeQueue;
      const snapshot = copy(state); active = true; transactionCount++;
      try { await callback(); } catch (error) { state = snapshot; throw error; } finally { active = false; release(); }
    } }; return session;
  };
  const service = createPartsService({ Model, Users, Parts, ensureIndexes: async () => {}, startSession,
    applyMovement: async (data, session) => {
      assert.ok(session.inTransaction()); assert.equal(data.type, 'REPAIR_ISSUE'); assert.equal(data.recordedBy, tech._id); assert.equal(data.reference, ids.case);
      if (state.movements.some(item => item.operationKey === data.operationKey)) throw Object.assign(new Error('duplicate'), { code: 11000 });
      if (state.part.availableQuantity < data.quantity) throw Object.assign(new Error('Insufficient stock'), { statusCode: 409 });
      movementCalls++; state.part.availableQuantity -= data.quantity;
      const movement = { _id: `movement-${state.movements.length}`, ...data }; state.movements.push(movement);
      if (throwsAfterMovement) throw new Error('Simulated write failure');
      return { movement, part: copy(state.part) };
    } });
  return { service, get state() { return state; }, get movementCalls() { return movementCalls; }, get transactionCount() { return transactionCount; }, set casFails(value) { casFails = value; }, set throwsAfterMovement(value) { throwsAfterMovement = value; }, set user(value) { user = value; } };
}
async function reject(promise, status) { await assert.rejects(promise, error => error.status === status || error.statusCode === status); }

test('central inventory compatibility is exact normalized model/full-brand-model, never substring', () => {
  assert.equal(requestInput(body({ partId: 'ABCDEFABCDEFABCDEFABCDEF' })).partId, 'abcdefabcdefabcdefabcdef');
  const device = { brand: 'Samsung', model: 'Galaxy A52' };
  assert.equal(compatibleWith({ compatibleModels: ['  samsung   GALAXY a52 '] }, device), true);
  assert.equal(compatibleWith({ compatibleModels: ['galaxy a52'] }, device), true);
  for (const model of ['Galaxy A5', 'Galaxy A52S', '*', 'Samsung']) assert.equal(compatibleWith({ compatibleModels: [model] }, device), false);
  assert.equal(compatibleWith(part(), { model: '' }), false);
});
test('parts listing is scoped; inventory fields and compatibility reflect the shared Part contract', async () => {
  const f = fixture(); const result = await f.service.list(ids.case, tech);
  assert.equal(result.parts[0].partCode, 'SCREEN-TEST'); assert.equal(result.parts[0].compatible, true);
  await reject(f.service.list(ids.case, { ...tech, _id: ids.other }), 404);
  await reject(f.service.list(ids.case, { role: 'Admin' }, { limit: '1000' }), 400);
});
test('one consumption links movement, approval line, actual unit cost and actor; retry does not decrement again', async () => {
  const f = fixture(); const r = await f.service.consume(ids.case, body(), tech);
  assert.equal(f.state.part.availableQuantity, 2); assert.equal(f.state.movements.length, 1); assert.equal(r.__v, 1);
  const entry = r.execution.partsUsed[0]; assert.equal(entry.unitCost, 1200); assert.equal(entry.quotationItemIndex, 0); assert.equal(entry.consumedBy, ids.tech); assert.equal(entry.movementId, 'movement-0');
  await f.service.consume(ids.case, body(), tech);
  assert.equal(f.state.part.availableQuantity, 2); assert.equal(f.movementCalls, 1);
  await reject(f.service.consume(ids.case, body({ quantity: 2 }), tech), 409);
});
test('parallel identical retries result in one issue using the transaction contract', async () => {
  const f = fixture(); await Promise.all([f.service.consume(ids.case, body(), tech), f.service.consume(ids.case, body(), tech)]);
  assert.equal(f.state.movements.length, 1); assert.equal(f.state.part.availableQuantity, 2);
});
test('stock mutation rolls back when case CAS fails or writing fails after movement', async () => {
  for (const mode of ['casFails', 'throwsAfterMovement']) {
    const f = fixture(); f[mode] = true;
    await assert.rejects(f.service.consume(ids.case, body(), tech));
    assert.equal(f.state.part.availableQuantity, 3); assert.equal(f.state.movements.length, 0); assert.equal(f.state.record.execution.partsUsed, undefined);
  }
});
test('invalid IDs, quantities, scope confirmation and spoofed price/actor are rejected before stock changes', async () => {
  for (const changes of [{ partId: 'bad' }, { quantity: 0 }, { quantity: -1 }, { quantity: 1.5 }, { quantity: 1001 }, { withinApprovedScope: false }, { scopeNote: '' }, { unitCost: 0 }, { consumedBy: 'someone' }, { operationId: 'x' }, { quotationVersion: '1' }]) {
    const f = fixture(); await reject(f.service.consume(ids.case, body(changes), tech), 400); assert.equal(f.movementCalls, 0);
  }
});
test('incompatible, insufficient, over-scope, Labour and stale quote/version do not consume stock', async () => {
  for (const mutate of [f => f.state.part.compatibleModels = ['Different model'], f => f.state.part.availableQuantity = 0, f => f.state.record.quotations[0].items[0].quantity = 0, f => f.state.record.quotations.push({ version: 2, status: 'Pending', scope: 'Changed' }), f => f.state.record.__v++, f => f.state.record.quotations[0].version = 2, f => f.state.record.quotations[0].items[0].type = 'Labour']) {
    const f = fixture(); mutate(f); await reject(f.service.consume(ids.case, body(), tech), 409); assert.equal(f.movementCalls, 0);
  }
  const f = fixture(); await f.service.consume(ids.case, body({ quantity: 2 }), tech);
  await reject(f.service.consume(ids.case, body({ expectedVersion: 1, operationId: 'another-operation' }), tech), 409);
  assert.equal(f.state.part.availableQuantity, 1);
});
test('unassigned technicians, customer and inactive assignee cannot consume; replay also checks current access', async () => {
  const f = fixture();
  await reject(f.service.consume(ids.case, body(), { ...tech, role: 'Customer' }), 403);
  await reject(f.service.consume(ids.case, body(), { ...tech, _id: ids.other }), 404);
  f.user = { ...tech, isActive: false }; await reject(f.service.consume(ids.case, body(), tech), 409); f.user = tech;
  await f.service.consume(ids.case, body(), tech); f.state.record.assignedTechnician = ids.other;
  await reject(f.service.consume(ids.case, body(), tech), 404);
});
test('new consumption invalidates successful tests but preserves historical failures and passes', async () => {
  const f = fixture(); f.state.record.status = 'Quality check';
  f.state.record.execution.checks = [{ name: 'Core functionality', result: 'Fail', notes: 'Still no display' }];
  f.state.record.execution.workRevision = 2;
  const r = await f.service.consume(ids.case, body(), tech);
  assert.equal(r.status, 'In repair'); assert.equal(r.execution.workRevision, 3);
  assert.ok(r.execution.checks.every(check => check.result === 'Pending'));
  assert.equal(r.execution.checkHistory[0].checks[0].result, 'Fail');
});
test('closed case blocks new issue but an identical committed operation can be safely replayed', async () => {
  const f = fixture(); await f.service.consume(ids.case, body(), tech);
  f.state.record.status = 'Ready for return'; f.state.record.execution.outcome = 'Repaired';
  await f.service.consume(ids.case, body(), tech); assert.equal(f.state.part.availableQuantity, 2);
  await reject(f.service.consume(ids.case, body({ expectedVersion: 1, operationId: 'new-closed-request' }), tech), 409);
});

test('revised quote cannot replenish already-consumed budget for the same part or unchanged line', async () => {
  const f = fixture(); await f.service.consume(ids.case, body({ quantity: 2 }), tech);
  f.state.record.quotations.push({ version: 2, status: 'Accepted', scope: 'Same work revised price', items: [{ type: 'Part', description: 'Replacement screen', quantity: 2 }] });
  await reject(f.service.consume(ids.case, body({ expectedVersion: 1, quotationVersion: 2, operationId: 'revise-attempt-1' }), tech), 409);
  f.state.record.quotations[1].items[0].quantity = 3;
  await f.service.consume(ids.case, body({ expectedVersion: 1, quotationVersion: 2, operationId: 'revise-attempt-2' }), tech);
  assert.equal(f.state.part.availableQuantity, 0);
});
