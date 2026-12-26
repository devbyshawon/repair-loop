const { randomUUID } = require('node:crypto');
const { only, fail, text, checkVersion, scope, version, latest, checksFor,
  invalidateChecks, appendAudit, REQUIRED_CHECKS } = require('../execution/workflow');
const STAFF = ['Manager', 'Admin', 'Technician'];
const ACTIVE = ['Approved', 'In repair', 'Quality check', 'Assessing', 'Awaiting approval', 'Quotation rejected'];
const normal = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
const manager = actor => ['Manager', 'Admin'].includes(actor.role);
function authorise(record, actor) {
  if (!STAFF.includes(actor.role)) fail('Only repair staff may change rework.', 403);
  if (actor.role === 'Technician' && String(record.assignedTechnician) !== String(actor._id)) fail('Repair case not found.', 404);
}
function activeTech(tech) {
  if (!tech || tech.role !== 'Technician' || tech.isActive === false) fail('Choose an active Technician account.', 409);
}
function received(record) {
  const when = new Date(record.intake?.receivedAt).getTime();
  if (!Number.isFinite(when) || when > Date.now()) fail('Physical receipt must be confirmed before rework.', 409);
}
function accepted(record) {
  const quote = latest(record);
  if (!quote || quote.status !== 'Accepted' || quote.supersededAt || !Number.isSafeInteger(quote.version) || !quote.scope?.trim()) fail('The latest repair scope needs customer approval through Feature 1.', 409);
  const request = record.rework?.needsApproval;
  if (request && quote.version <= request.fromVersion) fail('Issue and obtain approval for a revised quotation through Feature 1 before continuing.', 409);
  received(record);
  if (record.diagnosis?.unrepairable) fail('An unrepairable assessment cannot authorise corrective work.', 409);
  return quote;
}
function ensureOpen(record, actor) {
  authorise(record, actor);
  if (!record.rework || record.rework.state === 'Closed' || !ACTIVE.includes(record.status) || record.execution?.outcome !== 'Rework pending') fail('There is no editable rework record on this case. Closed records are read-only.', 409);
}
function workAllowed(record, actor, tech) {
  ensureOpen(record, actor); activeTech(tech); accepted(record);
  if (String(tech._id) !== String(record.assignedTechnician)) fail('Refresh the assigned technician.', 409);
  if (!['Approved', 'In repair', 'Quality check'].includes(record.status)) fail('Wait for revised quotation approval through Feature 1.', 409);
}
function sourceFailure(record) {
  const e = record.execution || {};
  const snapshots = [...(e.checkHistory || []), { checks: e.checks || [],
    inspectedAt: e.checksRecordedAt, inspectedBy: e.checksRecordedBy,
    quotationVersion: e.checksQuotationVersion, workRevision: e.checksWorkRevision }];
  const usable = snapshots.filter(item => item.checks?.some(check => check.result !== 'Pending'));
  const failed = usable.findLastIndex(item => item.checks.some(check => check.result === 'Fail'));
  if (failed < 0 || usable.slice(failed + 1).some(item => item.checks.length && item.checks.every(check => check.result === 'Pass'))) return null;
  return structuredClone(usable[failed]);
}
function canOpen(record) {
  return !record.rework && ['In repair', 'Quality check'].includes(record.status)
    && (!record.execution?.outcome || record.execution.outcome === 'Pending') && Boolean(sourceFailure(record));
}
function audit(rework, actor, event, now, details = {}) {
  if ((rework.history || []).length >= 300) fail('Rework history is full. Ask the manager to archive this case.', 409);
  rework.history = [...(rework.history || []), { event, recordedAt: now,
    recordedBy: String(actor._id), actorName: actor.fullName, actorRole: actor.role, ...details }];
}
function finishPatch(record, rework, execution, status, actor, event, now) {
  appendAudit(execution, record, actor, event, now);
  if (Buffer.byteLength(JSON.stringify({ rework, execution })) > 4 * 1024 * 1024) fail('Case history is too large for another update.', 409);
  return { rework, execution, status };
}
function pendingExecution(record, actor, reason, now) {
  const execution = invalidateChecks({ ...(record.execution || {}) }, record, actor, reason, now);
  execution.outcome = 'Rework pending'; execution.stage = 'Rework';
  execution.outcomeReason = '';
  for (const key of ['closedAt', 'closedBy', 'readyForReturnAt', 'completedAt']) delete execution[key];
  return execution;
}
function openPatch(record, body, actor, tech, now = new Date()) {
  only(body, ['expectedVersion', 'reason', 'technicianId'], 'rework request');
  authorise(record, actor); checkVersion(record, body.expectedVersion);
  if (!canOpen(record)) fail('Open rework from a failed F5 inspection before final repair closure. An existing rework record cannot be replaced.', 409);
  accepted(record); activeTech(tech);
  if (String(tech._id) !== body.technicianId) fail('Choose the responsible technician.');
  if (!manager(actor) && String(tech._id) !== String(record.assignedTechnician)) fail('Only Manager or Admin may reassign a case.', 403);
  const reason = text(body.reason, 'Reason for failure and rework', 4000, true);
  const rework = { id: randomUUID(), state: 'Open', outcome: 'Pending', openedAt: now,
    openedBy: String(actor._id), openedByName: actor.fullName, reason,
    source: sourceFailure(record), revision: 0, tasks: [], requiredParts: [], notes: '', attempts: [], history: [] };
  audit(rework, actor, 'Rework opened', now, { reason, assignedTechnician: String(tech._id), source: rework.source });
  const execution = pendingExecution(record, actor, 'Failed inspection opened for rework', now);
  execution.technician = tech.fullName;
  return { ...finishPatch({ ...record, assignedTechnician: tech._id }, rework, execution, 'In repair', actor, 'Rework opened', now), assignedTechnician: tech._id };
}
function taskInputs(input, old, tech, now) {
  if (!Array.isArray(input) || !input.length || input.length > 100) fail('Record 1–100 corrective tasks.');
  const seen = new Set();
  const tasks = input.map(item => {
    only(item, ['id', 'title', 'status', 'action', 'blockedReason'], 'corrective task');
    const saved = item.id ? old.find(task => task.id === item.id) : null;
    if (item.id && !saved) fail('Unknown corrective task. Refresh the case.', 409);
    const id = saved?.id || randomUUID();
    if (seen.has(id)) fail('Duplicate corrective task.'); seen.add(id);
    if (!['Pending', 'In progress', 'Done', 'Blocked'].includes(item.status)) fail('Choose a valid corrective task status.');
    return { id, title: text(item.title, 'Corrective task', 300, true), status: item.status,
      action: text(item.action, 'Corrective action and observations', 4000, item.status === 'Done'),
      blockedReason: item.status === 'Blocked' ? text(item.blockedReason, 'Blocking reason', 4000, true) : '',
      responsibleUserId: String(tech._id), responsibleName: tech.fullName, updatedAt: now };
  });
  if (old.some(task => !seen.has(task.id))) fail('Recorded corrective tasks cannot be deleted.');
  return tasks;
}
function compatible(part, device) {
  const model = normal(device?.model);
  return Boolean(model) && (part.compatibleModels || []).some(item => [model, normal(`${device.brand || ''} ${device.model}`)].includes(normal(item)));
}
function consumed(record, requirementId) {
  return (record.execution?.partsUsed || []).filter(item => item.reworkId === record.rework?.id && item.requirementId === requirementId).reduce((sum, item) => sum + item.quantity, 0);
}
function requirements(record, input, parts, actor) {
  if (!Array.isArray(input) || input.length > 50) fail('Record up to 50 required parts.');
  const previous = record.rework.requiredParts || [], seen = new Set(), partIds = new Set();
  const result = input.map(item => {
    only(item, ['id', 'partId', 'quantity', 'reason', 'cancelled', 'cancellationReason'], 'part requirement');
    const old = item.id ? previous.find(row => row.id === item.id) : null;
    if (item.id && !old) fail('Unknown part requirement.', 409);
    const id = old?.id || randomUUID();
    if (seen.has(id)) fail('Duplicate part requirement.'); seen.add(id);
    if (typeof item.partId !== 'string' || !/^[a-f\d]{24}$/i.test(item.partId)) fail('Select a shared inventory part.');
    const partId = item.partId.toLowerCase();
    if (partIds.has(partId)) fail('Combine quantities for the same inventory part.'); partIds.add(partId);
    if (old && String(old.partId) !== partId) fail('A recorded requirement cannot change its part. Cancel it with a reason and add another part.');
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000 || item.quantity < consumed(record, id)) fail('Part quantity must be 1–1000 and cannot be below recorded consumption.');
    if (item.cancelled !== undefined && typeof item.cancelled !== 'boolean') fail('Invalid cancellation choice.');
    if (Boolean(item.cancelled) !== Boolean(old?.cancelled) && !manager(actor)) fail('Only Manager or Admin may cancel or restore a part requirement.', 403);
    const cancellationReason = item.cancelled ? text(item.cancellationReason, 'Part cancellation reason', 1000, true) : '';
    const part = parts.find(row => String(row._id) === partId);
    if (!part && !item.cancelled) fail('Required inventory part not found.', 404);
    if (!item.cancelled && !compatible(part, record.device)) fail('The required part is incompatible with this device.', 409);
    return { id, partId, quantity: item.quantity, reason: text(item.reason, 'Reason this part is required', 1000, true),
      cancelled: Boolean(item.cancelled), cancellationReason, name: part?.name || old?.name, partCode: part?.partCode || old?.partCode,
      availableAtPlanning: part?.availableQuantity ?? null };
  });
  if (previous.some(row => !seen.has(row.id))) fail('Recorded part requirements cannot be deleted. A manager can cancel them with a reason.');
  return result;
}
function planPatch(record, body, actor, tech, parts, now = new Date()) {
  only(body, ['expectedVersion', 'technicianId', 'tasks', 'requiredParts', 'notes'], 'corrective plan');
  checkVersion(record, body.expectedVersion); ensureOpen(record, actor); accepted(record); activeTech(tech);
  if (!['Approved', 'In repair', 'Quality check'].includes(record.status)) fail('Wait for revised quotation approval.', 409);
  if (String(tech._id) !== body.technicianId) fail('Choose the responsible technician.');
  if (!manager(actor) && String(tech._id) !== String(record.assignedTechnician)) fail('Only Manager or Admin may reassign rework.', 403);
  if (record.rework.state === 'Awaiting retest') fail('Record the pending repeat test before changing corrective work.', 409);
  const rework = structuredClone(record.rework);
  rework.tasks = taskInputs(body.tasks, rework.tasks, tech, now);
  rework.requiredParts = requirements(record, body.requiredParts, parts, actor);
  rework.notes = text(body.notes, 'Rework notes', 8000);
  const summary = value => JSON.stringify({
    tasks: value.tasks.map(({ updatedAt: _time, ...task }) => task),
    requiredParts: value.requiredParts.map(({ availableAtPlanning: _stock, ...part }) => part), notes: value.notes,
  });
  if (String(tech._id) === String(record.assignedTechnician) && record.rework.scopeVersion === latest(record).version
    && summary(record.rework) === summary(rework)) fail('No corrective actions changed. Record the additional work before submitting another test.', 409);
  rework.revision += 1; rework.state = 'Open'; rework.scopeVersion = latest(record).version;
  audit(rework, actor, 'Corrective plan and actions saved', now, { revision: rework.revision, quotationVersion: rework.scopeVersion,
    assignedTechnician: String(tech._id), tasks: structuredClone(rework.tasks), requiredParts: structuredClone(rework.requiredParts), notes: rework.notes });
  const execution = pendingExecution(record, actor, 'Corrective work changed', now);
  execution.technician = tech.fullName;
  return { ...finishPatch({ ...record, assignedTechnician: tech._id }, rework, execution, 'In repair', actor, 'Corrective work saved', now), assignedTechnician: tech._id };
}
function partsComplete(record) {
  return (record.rework.requiredParts || []).every(row => row.cancelled || consumed(record, row.id) >= row.quantity);
}
function submitPatch(record, body, actor, tech, now = new Date()) {
  only(body, ['expectedVersion'], 'repeat test submission');
  checkVersion(record, body.expectedVersion); workAllowed(record, actor, tech);
  const rework = structuredClone(record.rework);
  if (rework.state !== 'Open' || !rework.tasks.length || rework.tasks.some(task => task.status !== 'Done' || !task.action.trim())) fail('Complete and save every corrective task before repeat testing.', 409);
  if (!partsComplete(record)) fail('Record consumption for required parts, or have the manager cancel the requirement with a reason.', 409);
  if (rework.scopeVersion !== latest(record).version) fail('Review and save the corrective plan against the newly approved quotation first.', 409);
  if (rework.attempts.at(-1)?.revision >= rework.revision) fail('Record further corrective actions before another repeat test.', 409);
  if (rework.attempts.length >= 30) fail('Repeat-test history is full. Ask the manager to archive the case.', 409);
  const names = new Map();
  for (const check of [...checksFor(record.execution), ...rework.source.checks, ...REQUIRED_CHECKS.map(name => ({ name }))]) {
    if (!names.has(normal(check.name))) names.set(normal(check.name), check.name);
  }
  rework.attempts.push({ id: randomUUID(), number: rework.attempts.length + 1, revision: rework.revision,
    quotationVersion: latest(record).version, submittedAt: now, submittedBy: String(actor._id), result: 'Pending',
    tasks: structuredClone(rework.tasks), requiredParts: structuredClone(rework.requiredParts),
    checks: [...names.values()].map(name => ({ name, result: 'Pending', notes: '' })) });
  rework.state = 'Awaiting retest';
  audit(rework, actor, 'Submitted for repeat testing', now, { attemptId: rework.attempts.at(-1).id });
  const execution = { ...record.execution, stage: 'Rework repeat testing' };
  return finishPatch(record, rework, execution, 'Quality check', actor, 'Rework submitted for testing', now);
}
function inspectionPatch(record, body, actor, tech, now = new Date()) {
  only(body, ['expectedVersion', 'attemptId', 'checks'], 'repeat test');
  checkVersion(record, body.expectedVersion); workAllowed(record, actor, tech);
  const rework = structuredClone(record.rework), attempt = rework.attempts.at(-1);
  if (rework.state !== 'Awaiting retest' || !attempt || attempt.id !== body.attemptId || attempt.result !== 'Pending') fail('This repeat-test attempt is no longer pending. Refresh the case.', 409);
  if (attempt.revision !== rework.revision || attempt.quotationVersion !== latest(record).version) fail('The approved scope changed. Request a revised test submission before recording results.', 409);
  if (!Array.isArray(body.checks) || !body.checks.length || body.checks.length > 50) fail('Record up to 50 repeat tests.');
  const seen = new Set();
  attempt.checks = body.checks.map(input => {
    only(input, ['name', 'result', 'notes'], 'repeat test check');
    const name = text(input.name, 'Test name', 200, true), key = normal(name);
    if (seen.has(key)) fail('Repeat-test names must be unique.'); seen.add(key);
    const saved = record.rework.attempts.at(-1).checks.find(check => normal(check.name) === key);
    if (saved && saved.name !== name) fail('Keep the original required test names.');
    if (!['Pass', 'Fail'].includes(input.result)) fail('Every repeat test needs Pass or Fail before saving.');
    return { name, result: input.result, notes: text(input.notes, 'Supporting repeat-test notes', 4000, true),
      inspectedAt: now, inspectedBy: String(actor._id), inspectorName: actor.fullName };
  });
  if (record.rework.attempts.at(-1).checks.some(check => !seen.has(normal(check.name)))) fail('Keep every required and previously recorded test.');
  attempt.completedAt = now; attempt.inspectedBy = String(actor._id); attempt.inspectorName = actor.fullName;
  attempt.result = attempt.checks.every(check => check.result === 'Pass') ? 'Pass' : 'Fail';
  rework.state = attempt.result === 'Pass' ? 'Verified' : 'Open';
  audit(rework, actor, 'Repeat test completed', now, { attemptId: attempt.id, result: attempt.result });
  const execution = { ...record.execution, checks: structuredClone(attempt.checks),
    checksRecordedAt: now, checksRecordedBy: String(actor._id), checksQuotationVersion: attempt.quotationVersion,
    checksWorkRevision: record.execution.workRevision || 0, stage: 'Rework quality check' };
  return finishPatch(record, rework, execution, 'Quality check', actor, 'Rework test completed', now);
}
function closePatch(record, body, actor, tech, now = new Date()) {
  only(body, ['expectedVersion', 'outcome', 'reason'], 'rework closure');
  checkVersion(record, body.expectedVersion); ensureOpen(record, actor);
  if (!['Repaired', 'Unsuccessful', 'Unrepairable'].includes(body.outcome)) fail('Choose a valid rework outcome.');
  const reason = text(body.reason, 'Closure reason', 4000, body.outcome !== 'Repaired');
  if (body.outcome === 'Repaired') {
    workAllowed(record, actor, tech);
    const r = record.rework, attempt = r.attempts.at(-1);
    if (r.state !== 'Verified' || attempt?.result !== 'Pass' || attempt.revision !== r.revision || attempt.quotationVersion !== latest(record).version || !partsComplete(record)
      || !r.tasks.length || r.tasks.some(task => task.status !== 'Done') || attempt.checks.some(check => check.result !== 'Pass' || !check.notes.trim())) fail('Pass all required repeat tests for the current corrective work and approved scope before successful closure.', 409);
  }
  const rework = structuredClone(record.rework);
  rework.state = 'Closed'; rework.outcome = body.outcome; rework.outcomeReason = body.outcome === 'Repaired' ? '' : reason;
  rework.closedAt = now; rework.closedBy = String(actor._id);
  const pending = rework.attempts.at(-1);
  if (pending?.result === 'Pending') { pending.result = 'Cancelled'; pending.cancellationReason = reason; pending.cancelledAt = now; }
  audit(rework, actor, 'Rework closed', now, { outcome: body.outcome, reason: rework.outcomeReason });
  const execution = { ...record.execution, stage: body.outcome === 'Repaired' ? 'Ready for return' : 'Rework closed',
    outcome: body.outcome, outcomeReason: rework.outcomeReason, closedAt: now, closedBy: String(actor._id) };
  if (body.outcome === 'Repaired') { execution.progress = 100; execution.readyForReturnAt = now; execution.completedAt = now; }
  else { delete execution.readyForReturnAt; delete execution.completedAt; }
  return finishPatch(record, rework, execution, body.outcome === 'Repaired' ? 'Ready for return' : body.outcome === 'Unsuccessful' ? 'Repair unsuccessful' : 'Closed - unrepairable', actor, 'Rework final outcome', now);
}
function requotePatch(record, body, actor, now = new Date()) {
  only(body, ['expectedVersion', 'reason'], 'revised quotation request');
  checkVersion(record, body.expectedVersion); ensureOpen(record, actor);
  if (!manager(actor)) fail('Only Manager or Admin may request a revised quotation.', 403);
  if (!['Approved', 'In repair', 'Quality check'].includes(record.status)) fail('A quotation request is already waiting for assessment or approval.', 409);
  const reason = text(body.reason, 'Additional scope or price change', 4000, true);
  const rework = structuredClone(record.rework);
  rework.needsApproval = { fromVersion: latest(record).version, reason, requestedAt: now, requestedBy: String(actor._id) };
  rework.revision += 1; rework.state = 'Open';
  const pending = rework.attempts.at(-1);
  if (pending?.result === 'Pending') { pending.result = 'Cancelled'; pending.cancelledAt = now; pending.cancellationReason = reason; }
  audit(rework, actor, 'Revised quotation requested', now, { reason, fromVersion: latest(record).version });
  const execution = pendingExecution(record, actor, 'Rework paused for revised quotation', now);
  execution.requotationReason = reason; execution.requotationRequestedAt = now; execution.requotationRequestedBy = String(actor._id);
  return finishPatch(record, rework, execution, 'Assessing', actor, 'Rework quotation handoff', now);
}
function caseJson(record, actor) {
  const r = record.rework;
  const base = { _id: String(record._id), __v: version(record), caseNumber: record.caseNumber,
    device: { category: record.device?.category, brand: record.device?.brand, model: record.device?.model },
    status: record.status, updatedAt: record.updatedAt, assignedTechnician: String(record.assignedTechnician || ''),
    permissions: { canOpen: STAFF.includes(actor.role) && canOpen(record), canEdit: false, isManager: manager(actor) },
    rework: r ? { id: r.id, state: r.state, outcome: r.outcome, outcomeReason: r.outcomeReason || '', closedAt: r.closedAt,
      attemptCount: r.attempts.length, lastTestResult: r.attempts.at(-1)?.result || '' } : null };
  if (!STAFF.includes(actor.role)) return base;
  base.customerName = record.customer?.name || ''; base.diagnosis = record.diagnosis?.findings || '';
  const quote = latest(record);
  base.authorisedWork = quote ? { version: quote.version, status: quote.status, scope: quote.scope, items: quote.items || [] } : null;
  base.rework = r || null; base.sourceFailure = !r ? sourceFailure(record) : null;
  base.partsUsed = record.execution?.partsUsed || [];
  base.permissions.canEdit = Boolean(r && r.state !== 'Closed' && ACTIVE.includes(record.status) && record.execution?.outcome === 'Rework pending');
  try { accepted(record); base.permissions.approvalReady = ['Approved', 'In repair', 'Quality check'].includes(record.status); }
  catch { base.permissions.approvalReady = false; }
  return base;
}
module.exports = { scope, only, fail, text, checkVersion, version, latest, manager, normal, authorise, activeTech,
  accepted, ensureOpen, workAllowed, sourceFailure, canOpen, audit, finishPatch, pendingExecution,
  openPatch, planPatch, submitPatch, inspectionPatch, closePatch, requotePatch, caseJson, compatible, consumed, partsComplete };
