const { test } = require('node:test');
const assert = require('node:assert/strict');
const { qualityPatch, outcomePatch, workPatch, caseJson, REQUIRED_CHECKS } = require('../src/modules/execution/workflow');
const tech = { _id: '222222222222222222222222', role: 'Technician', fullName: 'Technician A', isActive: true };
const customer = { _id: '333333333333333333333333', role: 'Customer' };
const now = new Date('2026-01-03T00:00:00Z');
function record() { return { _id: '111111111111111111111111', __v: 3, caseNumber: 'RL-QC', status: 'In repair', assignedTechnician: tech._id,
  intake: { receivedAt: '2025-01-01' }, quotations: [{ version: 1, status: 'Accepted', scope: 'Replace screen' }],
  execution: { progress: 100, workRevision: 1, stage: 'In repair', outcome: 'Pending', tasks: [{ id: 'task-a', title: 'Replace screen', status: 'Done', notes: '', blockedReason: '', updatedAt: '2026-01-01' }], partsUsed: [{ partId: 'old-part', quantity: 1 }] } }; }
function body(result = 'Pass') { return { expectedVersion: 3, checks: REQUIRED_CHECKS.map(name => ({ name, result, notes: result === 'Pending' ? '' : 'Physically tested and recorded' })) }; }
function err(fn, status) { assert.throws(fn, error => error.status === status); }
function checked(result = 'Pass') { const r = record(); return { ...r, ...qualityPatch(r, body(result), tech, tech, now), __v: 4 }; }

test('QC requires saved completed tasks, 100 percent, approval and active assigned technician', () => {
  for (const change of [r => r.execution.progress = 99, r => r.execution.tasks[0].status = 'Blocked', r => r.execution.tasks = [], r => r.status = 'Approved', r => r.quotations.push({ version: 2, status: 'Pending', scope: 'New scope' })]) {
    const r = record(); change(r); err(() => qualityPatch(r, body(), tech, tech), 409);
  }
  err(() => qualityPatch(record(), body(), customer, tech), 403);
  err(() => qualityPatch(record(), body(), { ...tech, _id: customer._id }, tech), 404);
  err(() => qualityPatch(record(), body(), tech, { ...tech, isActive: false }), 409);
});
test('required checks, unique names, fail/pass notes and immutable saved check names are enforced', () => {
  const r = record();
  const cases = [[], body().checks.slice(1), [...body().checks, { ...body().checks[0], name: '  CORE  FUNCTIONALITY ' }], body().checks.map(item => ({ ...item, notes: '' })), body().checks.map(item => ({ ...item, result: 'Unknown' }))];
  for (const checks of cases) err(() => qualityPatch(r, { expectedVersion: 3, checks }, tech, tech), 400);
  const custom = [...body().checks, { name: 'Touchscreen edge accuracy', result: 'Fail', notes: 'Top corner does not respond' }];
  const updated = { ...r, ...qualityPatch(r, { expectedVersion: 3, checks: custom }, tech, tech), __v: 4 };
  err(() => qualityPatch(updated, { expectedVersion: 4, checks: body().checks }, tech, tech), 400);
  err(() => outcomePatch(updated, { expectedVersion: 4, outcome: 'Repaired' }, tech, tech), 409);
});
test('saved inspection stamps actor/work revision/quote, remains pending outcome, and exact replay is no-op', () => {
  const r = checked();
  assert.equal(r.status, 'Quality check'); assert.equal(r.execution.outcome, 'Pending');
  assert.equal(r.execution.checksRecordedBy, tech._id); assert.equal(r.execution.checksWorkRevision, 1); assert.equal(r.execution.checksQuotationVersion, 1);
  assert.equal(qualityPatch(r, { ...body(), expectedVersion: 4 }, tech, tech), null);
  assert.equal(r.execution.partsUsed[0].partId, 'old-part');
});
test('changing a failed result archives the real failure; failed checks cannot be silently removed', () => {
  const r = checked('Fail'); const next = qualityPatch(r, { ...body(), expectedVersion: 4 }, tech, tech);
  assert.equal(next.execution.checkHistory.length, 1);
  assert.ok(next.execution.checkHistory[0].checks.every(check => check.result === 'Fail'));
  assert.equal(next.execution.checkHistory[0].complete, true);
  assert.ok(next.execution.checks.every(check => check.result === 'Pass'));
});
test('work changes invalidate prior passed QC and retain failed/passed snapshots for rework', () => {
  const r = checked();
  const next = workPatch(r, { expectedVersion: 4, execution: { progress: 100, tasks: r.execution.tasks.map(({ updatedAt, ...task }) => ({ ...task, notes: 'Adjusted connector after testing' })), workNotes: 'Retest required', delayReason: '' } }, tech, tech, now);
  assert.equal(next.status, 'In repair'); assert.equal(next.execution.workRevision, 2);
  assert.ok(next.execution.checks.every(check => check.result === 'Pending'));
  assert.ok(next.execution.checkHistory.at(-1).checks.every(check => check.result === 'Pass'));
  const changed = { ...r, ...next, __v: 5 };
  err(() => outcomePatch(changed, { expectedVersion: 5, outcome: 'Repaired' }, tech, tech), 409);
});
test('new quotation or fabricated complete progress cannot reuse old passed checks', () => {
  const r = checked(); r.quotations.push({ version: 2, status: 'Accepted', scope: 'Changed work' });
  err(() => outcomePatch(r, { expectedVersion: 4, outcome: 'Repaired' }, tech, tech), 409);
  const b = checked(); b.execution.tasks[0].status = 'In progress';
  err(() => outcomePatch(b, { expectedVersion: 4, outcome: 'Repaired' }, tech, tech), 409);
});
test('only full current QC can mark Ready for return, with server completion time', () => {
  const r = checked(); const next = outcomePatch(r, { expectedVersion: 4, outcome: 'Repaired' }, tech, tech, now);
  assert.equal(next.status, 'Ready for return'); assert.equal(next.execution.outcome, 'Repaired'); assert.equal(next.execution.readyForReturnAt, now);
  assert.equal(next.execution.closedBy, tech._id);
  err(() => workPatch({ ...r, ...next, __v: 5 }, { expectedVersion: 5, execution: {} }, tech, tech), 409);
  err(() => outcomePatch({ ...r, ...next, __v: 5 }, { expectedVersion: 5, outcome: 'Unsuccessful', reason: 'Change it' }, tech, tech), 409);
});
test('unsuccessful/unrepairable closure needs reason and preserves actual fail/pending results', () => {
  for (const outcome of ['Unsuccessful', 'Unrepairable']) {
    const r = checked('Fail'); r.execution.checks[0].result = 'Pending'; r.execution.progress = 65;
    err(() => outcomePatch(r, { expectedVersion: 4, outcome, reason: ' ' }, tech, tech), 400);
    const next = outcomePatch(r, { expectedVersion: 4, outcome, reason: 'Board damage cannot be repaired' }, tech, tech, now);
    assert.equal(next.execution.progress, 65); assert.equal(next.execution.readyForReturnAt, undefined);
    assert.deepEqual(next.execution.checks, r.execution.checks);
    assert.equal(next.status, outcome === 'Unsuccessful' ? 'Repair unsuccessful' : 'Closed - unrepairable');
  }
});
test('stale QC and forged closure/check metadata are rejected; customer sees only own outcome', () => {
  err(() => qualityPatch(record(), { ...body(), expectedVersion: 2 }, tech, tech), 409);
  err(() => qualityPatch(record(), { ...body(), checksRecordedBy: customer._id }, tech, tech), 400);
  err(() => outcomePatch(checked(), { expectedVersion: 4, outcome: 'Repaired', checks: body().checks }, tech, tech), 400);
  const r = checked('Fail'); const closed = { ...r, ...outcomePatch(r, { expectedVersion: 4, outcome: 'Unsuccessful', reason: 'Unable to repair safely' }, tech, tech) };
  const dto = caseJson(closed, customer); assert.equal(dto.execution.outcomeReason, 'Unable to repair safely'); assert.equal(dto.execution.checks, undefined);
});

test('manager handoff pauses repair for F1 revision without deleting work or old test evidence', () => {
  const { requotePatch } = require('../src/modules/execution/workflow');
  const r = checked('Fail'), admin = { _id: customer._id, role: 'Admin', fullName: 'Manager test' };
  err(() => requotePatch(r, { expectedVersion: 4, reason: 'More parts' }, tech), 403);
  err(() => requotePatch(r, { expectedVersion: 4, reason: '' }, admin), 400);
  const patch = requotePatch(r, { expectedVersion: 4, reason: 'Additional board replacement needs customer approval' }, admin, now);
  assert.equal(patch.status, 'Assessing'); assert.deepEqual(patch.execution.tasks, r.execution.tasks);
  assert.equal(patch.execution.checkHistory.at(-1).checks[0].result, 'Fail');
  assert.equal(r.quotations[0].status, 'Accepted');
  const paused = { ...r, ...patch, __v: 5 };
  err(() => workPatch(paused, { expectedVersion: 5, execution: {} }, tech, tech), 409);
});
