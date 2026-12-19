const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const createRouter = require('../src/modules/rework/routes');
const f = require('./helpers/rework-fixtures.cjs');
const { ids, admin, tech, base, task } = f;

test('HTTP API uses shared JWT + current DB roles, enforces ownership, CAS and guarded rework lifecycle', async t => {
  const secret = 'test-only-not-a-real-secret';
  const oldSecret = process.env.JWT_SECRET; process.env.JWT_SECRET = secret;
  const people = [admin, tech, { ...tech, _id: ids.otherTech, fullName: 'Other technician' },
    { _id: ids.customer, role: 'Customer', fullName: 'Customer A', isActive: true },
    { _id: ids.otherCustomer, role: 'Customer', fullName: 'Customer B', isActive: true },
    { _id: '121212121212121212121212', role: 'Inventory Officer', isActive: true }];
  let record = base(), forceConflict = false;
  const query = get => ({ select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => structuredClone(get()), then(resolve, reject) { return Promise.resolve(get()).then(resolve, reject); } });
  const scoped = filter => (!filter._id || String(filter._id) === ids.case) && (!filter.customerUser || String(filter.customerUser) === record.customerUser)
    && (!filter.assignedTechnician || String(filter.assignedTechnician) === record.assignedTechnician);
  const Model = { findOne: filter => query(() => scoped(filter) ? record : null),
    find: filter => query(() => scoped(filter) ? [record] : []), countDocuments: async filter => scoped(filter) ? 1 : 0,
    findOneAndUpdate: (filter, update) => query(() => {
      if (!scoped(filter) || forceConflict || filter.__v !== record.__v) return null;
      record = { ...record, ...structuredClone(update.$set), __v: record.__v + 1 }; return record;
    }) };
  const originalFind = User.findById;
  User.findById = id => query(() => people.find(person => person._id === String(id)));
  const users = { findById: User.findById, find: () => query(() => [tech, people[2]]) };
  const app = express(); app.use(express.json());
  app.use('/api/rework', createRouter({ Model, UserModel: users, PartModel: { find: () => query(() => []) }, inventory: { list: async () => ({ parts: [], total: 0, page: 1 }), consume: async () => { throw Object.assign(new Error('Test stock unavailable'), { status: 409 }); } } }));
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); User.findById = originalFind; if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; });
  const call = async (method, path, person, body, claims = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (person) headers.Authorization = `Bearer ${jwt.sign({ id: person._id, ...claims }, secret)}`;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/rework${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  const path = `/cases/${ids.case}`;
  assert.equal((await call('GET', path)).status, 401);
  assert.equal((await call('GET', path, people[5])).status, 403);
  assert.equal((await call('GET', path, people[2])).status, 404);
  assert.equal((await call('GET', path, people[4])).status, 404);
  assert.equal((await call('POST', path + '/open', people[3], {}, { role: 'Admin' })).status, 403);
  assert.equal((await call('GET', '/cases/not-an-id', admin)).status, 400);
  const customerView = await call('GET', path, people[3]); assert.equal(customerView.status, 200); assert.equal(customerView.body.sourceFailure, undefined);
  const opened = await call('POST', path + '/open', admin, { expectedVersion: 2, technicianId: ids.tech, reason: 'Correct touch failure' });
  assert.equal(opened.status, 200); assert.equal(opened.body.rework.state, 'Open');
  const plan = { expectedVersion: record.__v, technicianId: ids.tech, notes: 'Reseated cable', tasks: [task()], requiredParts: [] };
  forceConflict = true; assert.equal((await call('PATCH', path + '/plan', tech, plan)).status, 409); forceConflict = false;
  assert.equal((await call('PATCH', path + '/plan', tech, { ...plan, recordedBy: ids.admin })).status, 400);
  assert.equal((await call('PATCH', path + '/plan', tech, plan)).status, 200);
  assert.equal((await call('POST', path + '/submit', tech, { expectedVersion: 2 })).status, 409);
  assert.equal((await call('POST', path + '/submit', tech, { expectedVersion: record.__v })).status, 200);
  assert.equal((await call('PATCH', path + '/outcome', tech, { expectedVersion: record.__v, outcome: 'Repaired', reason: '' })).status, 409);
  const testBody = f.inspectBody(record, 'Fail'); assert.equal((await call('POST', path + '/inspection', tech, testBody)).status, 200);
  const closed = await call('PATCH', path + '/outcome', admin, { expectedVersion: record.__v, outcome: 'Unsuccessful', reason: 'Still fails touch test after correction' });
  assert.equal(closed.status, 200); assert.equal(closed.body.status, 'Repair unsuccessful');
  const own = await call('GET', path, people[3]); assert.equal(own.body.rework.outcome, 'Unsuccessful'); assert.equal(own.body.rework.attempts, undefined);
  assert.equal((await call('GET', path + '/parts', people[3])).status, 403);
  people[1].isActive = false; assert.equal((await call('GET', path, tech)).status, 403);
});
