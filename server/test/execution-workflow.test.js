const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { scope, restriction, workPatch, assignmentPatch, caseJson } = require('../src/modules/execution/workflow');
const Model = require('../src/modules/execution/CaseRecord');
const admin = { _id: '111111111111111111111111', role: 'Admin', fullName: 'Manager test' };
const tech = { _id: '222222222222222222222222', role: 'Technician', fullName: 'Technician A', isActive: true };
const customer = { _id: '333333333333333333333333', role: 'Customer' };
const now = new Date('2026-01-02T00:00:00Z');
function record() { return { _id: '444444444444444444444444', __v: 3, assignedTechnician: tech._id, customerUser: customer._id, status: 'Approved', intake: { receivedAt: '2025-01-01' }, quotations: [{ version: 1, status: 'Accepted', scope: 'Replace connector', items: [] }], execution: { partsUsed: [{ quantity: 1 }], checks: [{ name: 'Old check', result: 'Fail' }], checkHistory: [{ recordedAt: '2025-01-01' }] }, conditionPhotos: [{ data: Buffer.from('private') }], aiSuggestions: [{ label: 'private' }], customer: { name: 'Customer A', email: 'private@example.test' } }; }
function body() { return { expectedVersion: 3, execution: { progress: 25, workNotes: 'Inspected connector', delayReason: '', tasks: [{ title: 'Replace connector', status: 'In progress', notes: '' }] } }; }
function error(fn, status) { assert.throws(fn, err => err.status === status); }

test('scope never trusts frontend user IDs, and unrelated roles are rejected', () => {
  assert.deepEqual(scope(customer), { customerUser: customer._id });
  assert.deepEqual(scope(tech), { assignedTechnician: tech._id });
  assert.deepEqual(scope(admin), {});
  for (const role of ['Inventory Officer', 'Delivery Staff', 'Staff']) error(() => scope({ role }), 403);
});
test('only active approved work with latest accepted scope can begin', () => {
  assert.equal(restriction(record()), '');
  for (const status of ['Submitted', 'Awaiting approval', 'Quotation rejected', 'Ready for return', 'Closed - unrepairable', 'Repair unsuccessful']) {
    const r = record(); r.status = status; error(() => workPatch(r, body(), tech, tech), 409);
  }
  const r = record(); r.quotations.push({ version: 2, status: 'Pending', scope: 'Revised scope' });
  error(() => workPatch(r, body(), tech, tech), 409);
});
test('missing receipt, unrepairable and superseded approvals cannot start work', () => {
  for (const mutate of [r => { r.intake = {}; }, r => { r.intake.receivedAt = '2999-01-01'; }, r => { r.diagnosis = { unrepairable: true }; }, r => { r.quotations[0].supersededAt = now; }, r => { r.quotations[0].scope = ''; }]) {
    const r = record(); mutate(r); error(() => workPatch(r, body(), tech, tech), 409);
  }
});
test('approval remains usable after acceptance validity expires: validity is for acceptance', () => {
  const r = record(); r.quotations[0].validUntil = '2025-01-01'; assert.equal(restriction(r), '');
});
test('work requires the assigned active Technician and never customer-supplied technician text', () => {
  error(() => workPatch(record(), body(), customer, tech), 403);
  error(() => workPatch(record(), body(), { ...tech, _id: admin._id }, tech), 404);
  error(() => workPatch(record(), body(), tech, { ...tech, isActive: false }), 409);
  const b = body(); b.execution.technician = 'Impersonated'; error(() => workPatch(record(), b, admin, tech), 400);
});
test('CAS version is required and stale forms are rejected', () => {
  for (const expectedVersion of [undefined, '3', -1, 1.5]) error(() => workPatch(record(), { ...body(), expectedVersion }, tech, tech), 400);
  error(() => workPatch(record(), { ...body(), expectedVersion: 2 }, tech, tech), 409);
});
test('progress and blocked task validation do not mutate the saved snapshot', () => {
  const r = record(), before = JSON.stringify(r);
  for (const progress of [-1, 101, 12.5, '25']) { const b = body(); b.execution.progress = progress; error(() => workPatch(r, b, tech, tech), 400); }
  const b = body(); b.execution.tasks[0].status = 'Blocked'; error(() => workPatch(r, b, tech, tech), 400);
  b.execution.tasks[0].blockedReason = 'Waiting for compatible part';
  assert.equal(workPatch(r, b, tech, tech).execution.tasks[0].blockedReason, 'Waiting for compatible part');
  assert.equal(JSON.stringify(r), before);
});
test('saved work carries current actor, stable task IDs, quote version and preserved QC/parts', () => {
  const r = record(), next = workPatch(r, body(), tech, tech, now);
  assert.equal(next.status, 'In repair'); assert.equal(next.execution.technician, tech.fullName);
  assert.ok(next.execution.tasks[0].id); assert.deepEqual(next.execution.partsUsed, r.execution.partsUsed);
  assert.equal(next.execution.checks[0].result, 'Pending'); assert.deepEqual(next.execution.checkHistory.at(-1).checks, r.execution.checks); assert.deepEqual(next.execution.checkHistory[0], r.execution.checkHistory[0]);
  const log = next.execution.workLog[0]; assert.equal(log.recordedBy, tech._id); assert.equal(log.quotationVersion, 1); assert.equal(log.progress, 25);
  const r2 = { ...r, ...next, __v: 4 };
  const b = { expectedVersion: 4, execution: { ...body().execution, tasks: next.execution.tasks.map(({ updatedAt, ...task }) => task) } };
  assert.equal(workPatch(r2, b, tech, tech, new Date('2026-01-03')), null, 'identical save does not append audit or advance version');
  b.execution.progress = 30; const next2 = workPatch(r2, b, tech, tech, new Date('2026-01-03'));
  assert.equal(next2.execution.tasks[0].id, next.execution.tasks[0].id);
  assert.equal(next2.execution.workLog.length, 2);
  assert.equal(next2.execution.workLog[0].progress, 25);
});
test('recorded tasks cannot disappear and forged/duplicate IDs are rejected', () => {
  const r = record(); r.execution.tasks = [{ id: 'a', title: 'Keep this', status: 'Pending' }];
  let b = body(); b.execution.tasks = []; error(() => workPatch(r, b, tech, tech), 400);
  b = body(); b.execution.tasks[0].id = 'forged'; error(() => workPatch(r, b, tech, tech), 409);
  b.execution.tasks = [1, 2].map(() => ({ id: 'a', title: 'Keep this', status: 'Pending' })); error(() => workPatch(r, b, tech, tech), 400);
});
test('100 percent requires all tasks Done but never sets ready for return', () => {
  const b = body(); b.execution.progress = 100; error(() => workPatch(record(), b, tech, tech), 400);
  b.execution.tasks[0].status = 'Done'; const patch = workPatch(record(), b, tech, tech);
  assert.equal(patch.status, 'In repair'); assert.equal(patch.execution.outcome, 'Pending');
  for (const field of ['outcome', 'checks', 'partsUsed', 'workLog', 'stage']) { const x = body(); x.execution[field] = []; error(() => workPatch(record(), x, admin, tech), 400); }
  error(() => workPatch(record(), { ...body(), status: 'Ready for return' }, admin, tech), 400);
});
test('manager assignment audit retains work and rejects non-technicians', () => {
  const r = record(); const other = { ...tech, _id: '555555555555555555555555', fullName: 'Technician B' };
  const b = { expectedVersion: 3, technicianId: other._id };
  error(() => assignmentPatch(r, b, tech, other), 403);
  error(() => assignmentPatch(r, b, admin, { ...other, role: 'Customer' }), 400);
  const patch = assignmentPatch(r, b, admin, other, now);
  assert.equal(patch.assignedTechnician, other._id);
  assert.equal(patch.execution.workLog[0].previousTechnician, tech._id);
  assert.equal(patch.execution.workLog[0].recordedBy, admin._id);
  assert.deepEqual(patch.execution.partsUsed, r.execution.partsUsed);
});
test('Customer DTO hides internal notes, history, diagnosis, AI, photos and quote prices', () => {
  const r = record(); r.execution.workNotes = 'Private work'; r.execution.workLog = [{ actorName: 'Private staff' }];
  const json = caseJson(r, customer); const s = JSON.stringify(json);
  for (const forbidden of ['Private work', 'Private staff', 'private@example', 'conditionPhotos', 'aiSuggestions', 'authorisedWork', 'diagnosis', 'partsUsed']) assert.ok(!s.includes(forbidden));
  assert.equal(json.permissions.canUpdate, false); assert.equal(json.execution.progress, 0);
  assert.equal(caseJson(r, tech).diagnosis.findings, '');
});
test('execution view is a separate model over the same repaircases collection; F1 fields are not written', () => {
  assert.equal(Model.collection.name, 'repaircases');
  const doc = Model.hydrate(record());
  assert.equal(doc.assignedTechnician instanceof mongoose.Types.ObjectId, true);
  assert.equal(Model.schema.path('execution').instance, 'Mixed');
  assert.equal(Model.schema.path('conditionPhotos'), undefined);
});

test('legacy ObjectId references in parts/history survive without structured-clone corruption', () => {
  const r = record(); const partId = new mongoose.Types.ObjectId();
  r.execution.partsUsed = [{ partId, quantity: 1 }];
  const result = workPatch(r, body(), tech, tech);
  assert.equal(result.execution.partsUsed[0].partId.toHexString(), partId.toHexString());
  assert.equal(r.execution.workLog, undefined);
});
test('history capacity rejects another entry without trimming or mutating old history', () => {
  const r = record(); r.execution.workLog = Array.from({ length: 1000 }, () => ({ event: 'Existing' }));
  error(() => workPatch(r, body(), tech, tech), 409);
  assert.equal(r.execution.workLog.length, 1000);
  const large = record(); large.execution.workLog = [{ workNotes: 'x'.repeat(2 * 1024 * 1024) }];
  error(() => workPatch(large, body(), tech, tech), 409);
  assert.equal(large.execution.workLog.length, 1);
});
