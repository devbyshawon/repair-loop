const { test } = require('node:test');
const assert = require('node:assert/strict');
const f = require('./helpers/rework-fixtures.cjs');
const { w, ids, admin, tech, part, base, apply, opened, task, planBody, planned, submitted, inspectBody } = f;
const rejects = (fn, status) => assert.throws(fn, error => error.status === status);

test('opens from actual F5 failure, archives source, and locks normal F5 execution', () => {
  const record = base(), snapshot = structuredClone(record);
  const patch = w.openPatch(record, { expectedVersion: record.__v, technicianId: ids.tech, reason: 'Touch test failed' }, admin, tech);
  assert.deepEqual(record, snapshot);
  assert.equal(patch.rework.source.checks[1].result, 'Fail');
  assert.equal(patch.execution.outcome, 'Rework pending');
  assert.ok(patch.execution.checkHistory.some(item => item.checks[1].result === 'Fail'));
  assert.ok(require('../src/modules/execution/workflow').restriction(apply(record, patch)).includes('read-only'));
});
test('requires unresolved failure before final closure and disallows duplicate rework', () => {
  for (const status of ['Ready for return', 'Repair unsuccessful', 'Closed - unrepairable', 'Delivered']) {
    const record = base(); record.status = status;
    rejects(() => w.openPatch(record, { expectedVersion: 2, technicianId: ids.tech, reason: 'Retry' }, admin, tech), 409);
  }
  const pass = base(); pass.execution.checks.forEach(row => row.result = 'Pass'); assert.equal(w.canOpen(pass), false);
  const archived = base(); archived.execution.checkHistory.push({ checks: structuredClone(archived.execution.checks) }); archived.execution.checks.forEach(row => row.result = 'Pending');
  assert.equal(w.canOpen(archived), true);
  archived.execution.checkHistory.push({ checks: base().execution.checks.map(row => ({ ...row, result: 'Pass' })) });
  assert.equal(w.canOpen(archived), false);
  rejects(() => w.openPatch(opened(), { expectedVersion: 3, technicianId: ids.tech, reason: 'Another' }, admin, tech), 409);
});
test('enforces current case version, actual assignee, DB role and active technician', () => {
  const record = base(), body = { expectedVersion: 2, technicianId: ids.tech, reason: 'Failed test' };
  rejects(() => w.openPatch(record, { ...body, expectedVersion: 1 }, admin, tech), 409);
  rejects(() => w.openPatch(record, body, { ...tech, _id: ids.otherTech }, tech), 404);
  rejects(() => w.openPatch(record, body, { _id: ids.customer, role: 'Customer' }, tech), 403);
  rejects(() => w.openPatch(record, body, admin, { ...tech, isActive: false }), 409);
  rejects(() => w.openPatch(record, { ...body, recordedBy: ids.admin }, admin, tech), 400);
});
test('corrective tasks retain identity, personnel, blocking reasons and completed actions', () => {
  const record = opened();
  rejects(() => w.planPatch(record, planBody(record, { tasks: [{ ...task(), action: '' }] }), tech, tech, []), 400);
  rejects(() => w.planPatch(record, planBody(record, { tasks: [{ ...task(), status: 'Blocked', blockedReason: '' }] }), tech, tech, []), 400);
  const saved = planned(); assert.equal(saved.rework.tasks[0].responsibleUserId, ids.tech);
  rejects(() => w.planPatch(saved, planBody(saved, { tasks: [] }), tech, tech, []), 400);
  rejects(() => w.planPatch(saved, planBody(saved, { tasks: [{ ...task(), id: 'unknown' }] }), tech, tech, []), 409);
  rejects(() => w.planPatch(saved, planBody(saved, { tasks: [{ ...task(), id: saved.rework.tasks[0].id }] }), tech, tech, []), 409);
});
test('part planning checks exact model compatibility, quantity and manager cancellation', () => {
  const record = opened(), requirement = { partId: ids.part, quantity: 1, reason: 'Replace faulty screen', cancelled: false, cancellationReason: '' };
  assert.equal(w.compatible(part, record.device), true);
  assert.equal(w.compatible({ ...part, compatibleModels: ['M10'] }, record.device), false);
  rejects(() => w.planPatch(record, planBody(record, { requiredParts: [requirement] }), tech, tech, []), 404);
  rejects(() => w.planPatch(record, planBody(record, { requiredParts: [{ ...requirement, quantity: 0 }] }), tech, tech, [part]), 400);
  const saved = apply(record, w.planPatch(record, planBody(record, { requiredParts: [requirement] }), tech, tech, [part]));
  const fields = { ...saved.rework.requiredParts[0], cancelled: true, cancellationReason: 'No replacement needed after cable correction' };
  delete fields.name; delete fields.partCode; delete fields.availableAtPlanning;
  const tasks = saved.rework.tasks.map(({ id, title, status, action, blockedReason }) => ({ id, title, status, action, blockedReason }));
  rejects(() => w.planPatch(saved, planBody(saved, { tasks, requiredParts: [fields] }), tech, tech, [part]), 403);
  const cancelled = apply(saved, w.planPatch(saved, planBody(saved, { tasks, requiredParts: [fields] }), admin, tech, [part]));
  assert.equal(cancelled.rework.requiredParts[0].cancelled, true);
});
test('repeat testing requires completed actions and fulfilled parts', () => {
  const record = opened(); rejects(() => w.submitPatch(record, { expectedVersion: record.__v }, tech, tech), 409);
  const waiting = planned(); waiting.rework.requiredParts.push({ id: 'required', partId: ids.part, quantity: 1 });
  rejects(() => w.submitPatch(waiting, { expectedVersion: waiting.__v }, tech, tech), 409);
  assert.equal(submitted().rework.state, 'Awaiting retest');
});
test('repeat test retains all required names, notes, timestamps and failed attempts', () => {
  const record = submitted(), request = inspectBody(record, 'Fail');
  rejects(() => w.inspectionPatch(record, { ...request, checks: request.checks.slice(1) }, tech, tech), 400);
  rejects(() => w.inspectionPatch(record, { ...request, checks: request.checks.map(row => ({ ...row, notes: '' })) }, tech, tech), 400);
  const failed = apply(record, w.inspectionPatch(record, request, tech, tech));
  assert.equal(failed.rework.state, 'Open'); assert.equal(failed.rework.attempts[0].result, 'Fail');
  assert.equal(failed.rework.attempts[0].checks[1].inspectedBy, ids.tech);
  rejects(() => w.inspectionPatch(failed, inspectBody(failed), tech, tech), 409);
  rejects(() => w.submitPatch(failed, { expectedVersion: failed.__v }, tech, tech), 409);
  rejects(() => w.closePatch(failed, { expectedVersion: failed.__v, outcome: 'Repaired', reason: '' }, tech, tech), 409);
});
test('two real corrective attempts preserve failure then allow passed current scope closure', () => {
  let record = submitted(); record = apply(record, w.inspectionPatch(record, inspectBody(record, 'Fail'), tech, tech));
  const tasks = record.rework.tasks.map(({ id, title, status, action, blockedReason }) => ({ id, title, status, action: action + '; replaced loose connector', blockedReason }));
  record = apply(record, w.planPatch(record, planBody(record, { tasks }), tech, tech, []));
  record = apply(record, w.submitPatch(record, { expectedVersion: record.__v }, tech, tech));
  record = apply(record, w.inspectionPatch(record, inspectBody(record), tech, tech));
  assert.equal(record.rework.state, 'Verified');
  record = apply(record, w.closePatch(record, { expectedVersion: record.__v, outcome: 'Repaired', reason: '' }, tech, tech));
  assert.equal(record.status, 'Ready for return'); assert.equal(record.execution.progress, 100);
  assert.deepEqual(record.rework.attempts.map(row => row.result), ['Fail', 'Pass']);
  assert.ok(record.execution.readyForReturnAt); assert.ok(record.execution.checkHistory.some(row => row.checks.some(check => check.result === 'Fail')));
  rejects(() => w.planPatch(record, planBody(record), tech, tech, []), 409);
});
test('later work or quotation versions invalidate successful test eligibility', () => {
  let record = submitted(); record = apply(record, w.inspectionPatch(record, inspectBody(record), tech, tech));
  const old = structuredClone(record);
  const tasks = record.rework.tasks.map(({ id, title, status, action, blockedReason }) => ({ id, title, status, action: action + '; adjusted seating', blockedReason }));
  record = apply(record, w.planPatch(record, planBody(record, { tasks }), tech, tech, []));
  rejects(() => w.closePatch(record, { expectedVersion: record.__v, outcome: 'Repaired', reason: '' }, tech, tech), 409);
  old.quotations.push({ ...old.quotations[0], version: 2 });
  rejects(() => w.closePatch(old, { expectedVersion: old.__v, outcome: 'Repaired', reason: '' }, tech, tech), 409);
});
test('requote pauses repairs until new version accepted and reviewed; manager only', () => {
  const original = submitted(), body = { expectedVersion: original.__v, reason: 'Additional replacement requires approval' };
  rejects(() => w.requotePatch(original, body, tech), 403);
  let record = apply(original, w.requotePatch(original, body, admin));
  assert.equal(record.status, 'Assessing'); assert.equal(record.rework.attempts[0].result, 'Cancelled');
  rejects(() => w.planPatch(record, planBody(record), admin, tech, []), 409);
  record.status = 'Approved'; rejects(() => w.planPatch(record, planBody(record), admin, tech, []), 409);
  record.quotations.push({ ...record.quotations[0], version: 2, status: 'Pending' });
  rejects(() => w.planPatch(record, planBody(record), admin, tech, []), 409);
  record.quotations[1].status = 'Accepted';
  const tasks = record.rework.tasks.map(({ id, title, status, action, blockedReason }) => ({ id, title, status, action, blockedReason }));
  record = apply(record, w.planPatch(record, planBody(record, { tasks }), admin, tech, []));
  assert.equal(record.rework.scopeVersion, 2);
});
test('unsuccessful/unrepairable closure needs reason and never changes failures to pass', () => {
  for (const outcome of ['Unsuccessful', 'Unrepairable']) {
    let record = submitted(); record = apply(record, w.inspectionPatch(record, inspectBody(record, 'Fail'), tech, tech));
    rejects(() => w.closePatch(record, { expectedVersion: record.__v, outcome, reason: '' }, admin, tech), 400);
    record = apply(record, w.closePatch(record, { expectedVersion: record.__v, outcome, reason: 'Device cannot be corrected within safe limits' }, admin, tech));
    assert.equal(record.rework.state, 'Closed'); assert.equal(record.execution.outcome, outcome);
    assert.equal(record.execution.checks[1].result, 'Fail'); assert.equal(record.execution.readyForReturnAt, undefined);
    assert.equal(record.rework.attempts[0].result, 'Fail');
  }
});
test('customer DTO excludes internal diagnoses, original failures, costs and actions', () => {
  const record = planned(), dto = w.caseJson(record, { role: 'Customer', _id: ids.customer });
  assert.equal(dto.permissions.canEdit, false); assert.equal(dto.rework.state, 'Open');
  for (const field of ['source', 'tasks', 'history', 'attempts', 'requiredParts', 'reason']) assert.equal(dto.rework[field], undefined);
  for (const field of ['partsUsed', 'authorisedWork', 'diagnosis', 'customerName']) assert.equal(dto[field], undefined);
});
