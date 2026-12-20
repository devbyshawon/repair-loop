const { test } = require('node:test');
const assert = require('node:assert/strict');
const { filters, build, firstInspection } = require('../src/modules/reports/report');
const now = Date.parse('2026-12-20T12:00:00Z');
const f = () => filters({ from: '2026-12-01', to: '2026-12-20' }, now);
const tech = 'aaaaaaaaaaaaaaaaaaaaaaaa', id = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const checks = result => [{ name: 'Power', result: 'Pass' }, { name: 'Touch', result }, { name: 'Visual', result: 'Pass' }];
const base = () => ({ _id: id, caseNumber: 'RL-TEST', device: { category: 'Phone', brand: 'Samsung', model: 'Galaxy S22' },
  assignedTechnician: tech, intake: { receivedAt: '2026-12-02T00:00:00Z' }, status: 'Ready for return',
  quotations: [{ version: 1, status: 'Accepted' }, { version: 2, status: 'Accepted' }],
  execution: { outcome: 'Repaired', readyForReturnAt: '2026-12-03T00:00:00Z', checks: checks('Pass'), checksRecordedAt: '2026-12-02T22:00:00Z',
    checkHistory: [{ checks: checks('Fail'), inspectedAt: '2026-12-02T12:00:00Z', complete: true }], partsUsed: [] } });
const run = records => build(records, [{ _id: tech, fullName: 'Technician A' }], f(), now);

test('receipt cohort uses inclusive Dhaka days, strict dates and bounded filters', () => {
  const q = filters({ from: '2026-12-01', to: '2026-12-01' }, now);
  assert.equal(new Date(q.start).toISOString(), '2026-11-30T18:00:00.000Z');
  const a = base(); a.intake.receivedAt = '2026-11-30T18:00:00Z';
  const b = base(); b._id = 'c'.repeat(24); b.intake.receivedAt = '2026-12-01T18:00:00Z';
  assert.equal(build([a, b], [], q, now).summary.receivedCases, 1);
  for (const bad of [{ from: '2026-02-30' }, { from: '2027-01-01', to: '2026-01-01' }, { page: '0' }, { technician: '{}' }, { category: {} }, { outcome: 'Pass' }, { secret: 'x' }]) assert.throws(() => filters(bad, now), e => e.statusCode === 400);
});
test('rework pass preserves original first failure; turnaround uses receipt-to-ready', () => {
  const r = run([base()]);
  assert.equal(r.summary.firstPassRate, 0); assert.equal(r.summary.inspectedCases, 1);
  assert.equal(r.summary.averageTurnaroundHours, 24); assert.equal(r.summary.completedRepairs, 1);
  assert.equal(r.summary.approvedQuotations, 2); assert.equal(r.rows[0].technician, 'Technician A');
});
test('partial inspections excluded; undated completed history explicitly unknown', () => {
  const a = base(); a.execution.checkHistory = []; a.execution.checks[1].result = 'Pending';
  assert.equal(firstInspection(a, now).result, null);
  a.execution.checks = checks('Pass'); a.execution.checkHistory = [{ checks: checks('Fail') }];
  const r = run([a]); assert.equal(r.summary.firstPassRate, null); assert.equal(r.warnings.unknownInspectionOrder, 1);
});
test('F9 source failure beats later passing inspection', () => {
  const a = base(); a.execution.checkHistory = [];
  a.rework = { source: { checks: checks('Fail'), inspectedAt: '2026-12-02T01:00:00Z' },
    attempts: [{ checks: checks('Pass'), completedAt: '2026-12-02T03:00:00Z' }] };
  assert.equal(run([a]).rows[0].firstInspection, 'Fail');
});
test('invalid/future turnaround excluded; unsuccessful closure ready but not successful repair', () => {
  const a = base(); a.execution.readyForReturnAt = '2026-12-01';
  assert.equal(run([a]).summary.averageTurnaroundHours, null);
  const b = base(); b.execution.outcome = 'Unsuccessful'; b.execution.closedAt = '2026-12-03T12:00:00Z';
  const r = run([b]); assert.equal(r.summary.completedRepairs, 0); assert.equal(r.summary.averageTurnaroundHours, 36);
  a.execution.readyForReturnAt = '2027-01-01'; assert.equal(run([a]).summary.completedRepairs, 0);
});
test('literal filters; empty cohort gives N/A rates', () => {
  const q = filters({ from: '2026-12-01', to: '2026-12-20', category: 'phone', model: 'galaxy s22', technician: tech, outcome: 'Repaired' }, now);
  assert.equal(build([base()], [], q, now).summary.receivedCases, 1);
  q.model = '.*'; const r = build([base()], [], q, now);
  assert.equal(r.summary.receivedCases, 0); assert.equal(r.summary.firstPassRate, null); assert.equal(r.summary.averageTurnaroundHours, null);
});
test('queue and grouped totals reconcile without mutating input', () => {
  const a = base(); a.status = 'Awaiting approval'; a.execution.outcome = 'Pending'; a.execution.delayReason = 'Waiting for approval';
  const before = JSON.stringify(a), r = run([a]);
  assert.equal(r.summary.waitingCases, 1); assert.equal(r.summary.blockedCases, 1);
  assert.equal(r.byCategory[0].cases, 1); assert.equal(JSON.stringify(a), before);
});

test('first-pass percentage uses cases, not repeated inspection attempts', () => {
  const a = base(), b = base(); b._id = 'c'.repeat(24); b.execution.checkHistory = [];
  const r = run([a, b]);
  assert.equal(r.summary.inspectedCases, 2);
  assert.equal(r.summary.firstPassCases, 1);
  assert.equal(r.summary.firstPassRate, 50);
});
