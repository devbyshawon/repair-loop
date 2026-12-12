const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const router = require('../src/modules/execution/routes');
const ids = { admin: '111111111111111111111111', techA: '222222222222222222222222', techB: '333333333333333333333333', customerA: '444444444444444444444444', customerB: '555555555555555555555555', stock: '666666666666666666666666', delivery: '777777777777777777777777', manager: '888888888888888888888888', case: '999999999999999999999999' };
const roles = { admin: 'Admin', techA: 'Technician', techB: 'Technician', customerA: 'Customer', customerB: 'Customer', stock: 'Inventory Officer', delivery: 'Delivery Staff', manager: 'Manager' };
function fresh() { return { _id: ids.case, caseNumber: 'RL-TEST', __v: 0, customerUser: ids.customerA, assignedTechnician: ids.techA, customer: { name: 'A' }, device: {}, status: 'Approved', intake: { receivedAt: '2025-01-01' }, quotations: [{ version: 1, status: 'Accepted', scope: 'Fix port', items: [] }] }; }
const body = () => ({ expectedVersion: 0, execution: { progress: 25, workNotes: 'Private repair notes', delayReason: '', tasks: [{ title: 'Fix port', status: 'In progress' }] } });
function clone(v) { return structuredClone(v); }
function match(record, filter) { return Object.entries(filter).every(([key, value]) => value && typeof value === 'object' && '$exists' in value ? (key in record) === value.$exists : String(record[key]) === String(value)); }
class Query {
  constructor(run) { this.run = run; } select() { return this; } sort() { return this; } skip() { return this; } limit() { return this; } lean() { return Promise.resolve(this.run()); }
  then(a, b) { return this.lean().then(a, b); }
}
test('HTTP routes reuse shared JWT/live roles, enforce scope and reject racing writes', async t => {
  const original = User.findById; const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'only-an-isolated-test-secret';
  const users = Object.fromEntries(Object.entries(roles).map(([key, role]) => [ids[key], { _id: ids[key], fullName: key, role, isActive: true }]));
  User.findById = async id => users[String(id)] || null;
  let row = fresh(), race = false, writes = 0, lastFilter;
  const Model = {
    findOne: filter => new Query(() => match(row, filter) ? clone(row) : null),
    find: filter => new Query(() => match(row, filter) ? [clone(row)] : []),
    countDocuments: async filter => match(row, filter) ? 1 : 0,
    findOneAndUpdate: (filter, update) => new Query(() => {
      lastFilter = filter;
      if (race) { row.assignedTechnician = ids.techB; row.__v++; race = false; }
      if (!match(row, filter)) return null;
      assert.deepEqual(Object.keys(update).sort(), ['$inc', '$set']);
      for (const key of Object.keys(update.$set)) assert.ok(['execution', 'status', 'assignedTechnician'].includes(key));
      Object.assign(row, clone(update.$set)); row.__v++; writes++; return clone(row);
    }),
  };
  const app = express(); app.use(express.json()); app.use('/api/execution', router(Model, User));
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/execution`;
  async function req(path, key, method = 'GET', payload, claimRole) {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${jwt.sign({ id: ids[key], role: claimRole || roles[key] }, process.env.JWT_SECRET)}` } : {}) }, ...(payload ? { body: JSON.stringify(payload) } : {}) });
    return { status: response.status, data: await response.json() };
  }
  t.after(async () => { User.findById = original; if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  await t.test('unauthenticated, disallowed and inactive accounts fail', async () => {
    assert.equal((await req('/cases')).status, 401);
    for (const key of ['stock', 'delivery']) assert.equal((await req('/cases', key)).status, 403);
    users[ids.techB].isActive = false; assert.equal((await req('/cases', 'techB')).status, 403); users[ids.techB].isActive = true;
  });
  await t.test('own/assigned lists and direct URLs are scoped using DB role, not JWT role claim', async () => {
    for (const key of ['customerA', 'techA', 'manager', 'admin']) assert.equal((await req('/cases', key)).data.total, 1);
    for (const key of ['customerB', 'techB']) { assert.equal((await req('/cases', key)).data.total, 0); assert.equal((await req(`/cases/${ids.case}`, key, 'GET', null, 'Admin')).status, 404); }
    assert.equal((await req('/cases/bad', 'admin')).status, 400);
    assert.equal((await req('/cases?limit=1000', 'admin')).status, 400);
    assert.equal((await req(`/cases/${ids.case}/work`, 'customerA', 'PATCH', body())).status, 403);
  });
  await t.test('first update persists; Customer cannot see internal work; repeat is idempotent; stale conflicts', async () => {
    const result = await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', body());
    assert.equal(result.status, 200); assert.equal(result.data.status, 'In repair'); assert.equal(row.__v, 1); assert.equal(writes, 1);
    assert.equal((await req(`/cases/${ids.case}`, 'customerA')).data.execution.workNotes, undefined);
    const { tasks, progress, workNotes, delayReason } = result.data.execution;
    const replay = { expectedVersion: 1, execution: { tasks: tasks.map(({ updatedAt, ...task }) => task), progress, workNotes, delayReason } };
    assert.equal((await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', replay)).status, 200); assert.equal(writes, 1);
    assert.equal((await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', body())).status, 409);
  });
  await t.test('race during saving cannot overwrite reassignment or newer version', async () => {
    row = fresh(); race = true;
    assert.equal((await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', body())).status, 409);
    assert.equal(row.assignedTechnician, ids.techB); assert.equal(row.execution, undefined); assert.equal(lastFilter.assignedTechnician, ids.techA);
  });
  await t.test('manager assignment preserves CAS and revokes old technician access immediately', async () => {
    row = fresh();
    assert.equal((await req(`/cases/${ids.case}/assignment`, 'techA', 'PATCH', { expectedVersion: 0, technicianId: ids.techB })).status, 403);
    const result = await req(`/cases/${ids.case}/assignment`, 'admin', 'PATCH', { expectedVersion: 0, technicianId: ids.techB });
    assert.equal(result.status, 200); assert.equal(row.assignedTechnician, ids.techB); assert.equal(row.__v, 1);
    assert.equal((await req(`/cases/${ids.case}`, 'techA')).status, 404);
    assert.equal((await req(`/cases/${ids.case}`, 'techB')).status, 200);
  });
  await t.test('unapproved quotation and closure tampering are rejected over HTTP', async () => {
    row = fresh(); row.quotations.push({ version: 2, status: 'Pending', scope: 'More work' });
    assert.equal((await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', body())).status, 409);
    row = fresh(); assert.equal((await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', { ...body(), status: 'Ready for return' })).status, 400);
  });
  await t.test('parts routes reject customer/inventory/delivery roles before any inventory operation', async () => {
    for (const key of ['customerA', 'customerB', 'stock', 'delivery']) {
      assert.equal((await req(`/cases/${ids.case}/parts`, key)).status, 403);
      assert.equal((await req(`/cases/${ids.case}/parts/consume`, key, 'POST', {})).status, 403);
    }
  });
  await t.test('scoped quality and final outcome routes use saved state, CAS and shared roles', async () => {
    row = fresh(); row.status = 'In repair'; row.execution = { progress: 100, workRevision: 1, tasks: [{ id: 'a', title: 'Fix port', status: 'Done' }], outcome: 'Pending' };
    const checks = ['Power-on and charging', 'Core functionality', 'Final visual inspection'].map(name => ({ name, result: 'Pass', notes: 'Physically verified' }));
    assert.equal((await req(`/cases/${ids.case}/quality`, 'customerA', 'PATCH', { expectedVersion: 0, checks })).status, 403);
    assert.equal((await req(`/cases/${ids.case}/quality`, 'techB', 'PATCH', { expectedVersion: 0, checks })).status, 404);
    const inspected = await req(`/cases/${ids.case}/quality`, 'techA', 'PATCH', { expectedVersion: 0, checks });
    assert.equal(inspected.status, 200); assert.equal(inspected.data.status, 'Quality check');
    assert.equal((await req(`/cases/${ids.case}/outcome`, 'techA', 'PATCH', { expectedVersion: 0, outcome: 'Repaired' })).status, 409);
    const closed = await req(`/cases/${ids.case}/outcome`, 'techA', 'PATCH', { expectedVersion: 1, outcome: 'Repaired' });
    assert.equal(closed.status, 200); assert.equal(closed.data.status, 'Ready for return');
    assert.equal((await req(`/cases/${ids.case}/work`, 'techA', 'PATCH', { ...body(), expectedVersion: 2 })).status, 409);
  });

});
