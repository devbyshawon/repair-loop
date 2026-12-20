const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const createRouter = require('../src/modules/reports/routes');
test('report HTTP routes require current DB manager/admin role; scope filters and source records are read-only', async t => {
  const oldSecret = process.env.JWT_SECRET, originalFind = User.findById;
  process.env.JWT_SECRET = 'report-test-only';
  const id = 'b'.repeat(24), staff = 'a'.repeat(24);
  const people = ['Admin', 'Manager', 'Customer', 'Technician', 'Inventory Officer', 'Delivery Staff'].map((role, i) => ({ _id: String(i).repeat(24), role, isActive: true }));
  User.findById = async id => people.find(p => p._id === id);
  const row = { _id: id, caseNumber: 'RL-REPORT', assignedTechnician: staff,
    device: { category: 'Phone', model: 'S22' }, intake: { receivedAt: new Date('2026-12-02') }, execution: {}, quotations: [], status: 'Approved' };
  let reads = 0;
  const data = { repaircases: [row], users: [{ _id: staff, fullName: 'Tech', role: 'Technician' }], invoices: [], payments: [] };
  const database = { collection: name => ({ find() {
    reads++; let cap = Infinity;
    return { limit(n) { cap = n; return this; }, sort() { return this; }, async toArray() { return structuredClone(data[name].slice(0, cap)); } };
  } }) };
  const app = express(); app.use('/api/reports', createRouter({ db: () => database, clock: () => Date.parse('2026-12-20') }));
  app.use((error, req, res, next) => res.status(500).json({ message: error.message }));
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); User.findById = originalFind; if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; });
  const call = async (path, person, claimRole, method = 'GET') => {
    const headers = person ? { Authorization: 'Bearer ' + jwt.sign({ id: person._id, role: claimRole || person.role }, process.env.JWT_SECRET) } : {};
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/reports' + path, { headers, method });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const q = '?from=2026-12-01&to=2026-12-20';
  assert.equal((await call('/operations' + q)).status, 401);
  for (const person of people.slice(2)) assert.equal((await call('/operations' + q, person, 'Admin')).status, 403);
  assert.equal(reads, 0);
  const before = JSON.stringify(data);
  for (const person of people.slice(0, 2)) {
    const r = await call('/operations' + q, person);
    assert.equal(r.status, 200); assert.equal(r.body.summary.receivedCases, 1); assert.equal(r.body.rows[0].id, id);
    assert.equal(r.body.pageSize, 25); assert.equal(r.body.summary.collectedPaisa, 0);
  }
  assert.equal((await call('/operations?from=2026-02-30', people[0])).status, 400);
  assert.equal((await call('/operations' + q + '&category[x]=a', people[0])).status, 400);
  assert.equal((await call('/cases/nope' + q, people[0])).status, 400);
  assert.equal((await call('/cases/' + id + q + '&model=Other', people[0])).status, 404);
  const detail = await call('/cases/' + id + q, people[0]);
  assert.equal(detail.status, 200); assert.deepEqual(detail.body.parts, []); assert.deepEqual(detail.body.payments, []);
  assert.equal(detail.body.customerUser, undefined); assert.equal(detail.body.execution, undefined);
  assert.equal((await call('/technicians', people[0])).body.technicians[0].name, 'Tech');
  people[0].isActive = false;
  assert.equal((await call('/operations' + q, people[0])).status, 403);
  assert.equal(JSON.stringify(data), before);
  people[0].isActive = true;
  data.repaircases = Array.from({ length: 26 }, (_, n) => ({ ...structuredClone(row), _id: n.toString(16).padStart(24, '0') }));
  const page2 = await call('/operations' + q + '&page=2', people[0]);
  assert.equal(page2.body.rows.length, 1);
  assert.equal(page2.body.summary.receivedCases, 26);
  data.repaircases = Array(5001).fill(row);
  assert.equal((await call('/operations' + q, people[0])).status, 422);
});
