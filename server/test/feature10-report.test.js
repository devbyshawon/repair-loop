const { test } = require('node:test');
const assert = require('node:assert/strict');
const { filters, build } = require('../src/modules/reports/report');
const now = Date.parse('2026-12-20T12:00:00Z'), tech = 'a'.repeat(24);
const f = extra => filters({ from: '2026-12-01', to: '2026-12-20', ...extra }, now);
const base = () => ({ _id: 'b'.repeat(24), caseNumber: 'RL-TEST', assignedTechnician: tech,
  device: { category: 'Phone', model: 'Galaxy S22' }, intake: { receivedAt: '2026-12-02T00:00:00Z' },
  status: 'Approved', quotations: [{ version: 1, status: 'Accepted' }], execution: { outcome: 'Pending' } });
const run = (rows, q = f()) => build(rows, [{ _id: tech, fullName: 'Test technician' }], q, now);
test('date validation and Dhaka inclusive calendar boundaries', () => {
  const q = f({ from: '2026-12-01', to: '2026-12-01' });
  assert.equal(new Date(q.start).toISOString(), '2026-11-30T18:00:00.000Z');
  const a = base(), b = base(); a.intake.receivedAt = '2026-11-30T18:00:00Z'; b.intake.receivedAt = '2026-12-01T18:00:00Z';
  assert.equal(run([a, b], q).summary.receivedCases, 1);
  for (const bad of [{ from: '2026-02-30' }, { from: '2027-01-01' }, { page: '0' }, { technician: '{}' }, { category: {} }, { outcome: 'Pass' }, { sort: 'partsCost' }, { extra: 'x' }]) assert.throws(() => f(bad), e => e.statusCode === 400);
});
test('receipt/category/model/technician/outcome filters are literal and shared by source rows', () => {
  assert.equal(run([base()], f({ category: 'phone', model: 'galaxy s22', technician: tech, outcome: 'Pending' })).summary.receivedCases, 1);
  assert.equal(run([base()], f({ model: '.*' })).summary.receivedCases, 0);
  const a = base(); delete a.intake.receivedAt; assert.equal(run([a]).summary.receivedCases, 0);
  a.intake.receivedAt = '2027-01-01'; assert.equal(run([a]).summary.receivedCases, 0);
});
test('operational counts deduplicate accepted versions and retain current queue overlap', () => {
  const a = base(); a.quotations.push({ version: 1, status: 'Accepted' }, { version: 2, status: 'Pending' });
  a.execution.tasks = [{ status: 'Blocked' }];
  const r = run([a]); assert.equal(r.summary.approvedQuotations, 1); assert.equal(r.summary.approvedCases, 1);
  assert.equal(r.summary.waitingCases, 1); assert.equal(r.summary.blockedCases, 1);
  assert.equal(r.byTechnician[0].name, 'Test technician'); assert.equal(r.byCategory[0].cases, 1);
});
test('completed repairs require a valid ready timestamp and never treat failed closure as repaired', () => {
  const a = base(); a.execution.outcome = 'Repaired'; a.execution.readyForReturnAt = '2026-12-03';
  assert.equal(run([a]).summary.completedRepairs, 1);
  a.execution.readyForReturnAt = '2026-12-01'; assert.equal(run([a]).summary.completedRepairs, 0);
  a.execution.outcome = 'Unsuccessful'; assert.equal(run([a]).summary.completedRepairs, 0);
});
test('source data remains unchanged; later quality and financial fields are not exposed in Part 1', () => {
  const a = base(), before = JSON.stringify(a), r = run([a]);
  assert.equal(JSON.stringify(a), before);
  assert.equal(r.summary.firstPassRate, undefined); assert.equal(r.rows[0].payments, undefined);
  assert.equal(r.summary.partsCostPaisa, undefined);
});
