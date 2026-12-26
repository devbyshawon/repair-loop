const { randomUUID } = require('node:crypto');

const STAFF = ['Manager', 'Admin', 'Technician'];
const ACTIVE_STATES = ['Approved', 'In repair', 'Quality check'];
const REQUIRED_CHECKS = ['Power-on and charging', 'Core functionality', 'Final visual inspection'];
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${name} must be an object.`);
}
function only(value, allowed, name) {
  object(value, name);
  if (Object.keys(value).some(key => !allowed.includes(key))) fail(`Unsupported ${name} field.`);
}
function text(value, name, max, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(`${name} must be ${required ? 'non-empty ' : ''}text up to ${max} characters.`);
  return value.trim();
}
function scope(user) {
  if (user.role === 'Customer') return { customerUser: user._id };
  if (user.role === 'Technician') return { assignedTechnician: user._id };
  if (['Manager', 'Admin'].includes(user.role)) return {};
  fail('This role cannot access repair execution.', 403);
}
function version(record) { return record.__v === undefined ? 0 : record.__v; }
function checkVersion(record, expected) {
  if (!Number.isSafeInteger(expected) || expected < 0) fail('Provide the current case expectedVersion as a non-negative integer.');
  if (version(record) !== expected) fail('This case changed. Refresh it before saving again.', 409);
}
function latest(record) { return record.quotations?.at(-1); }
function restriction(record) {
  if (!ACTIVE_STATES.includes(record.status)) return 'Repair work requires an Approved, In repair or Quality check case. Closed repair records are read-only.';
  const quote = latest(record);
  if (quote?.status !== 'Accepted' || quote.supersededAt || !Number.isSafeInteger(quote.version) || quote.version < 1 || (typeof quote.scope !== 'string' || !quote.scope.trim())) return 'The latest quotation must have an accepted repair scope before work can begin.';
  if (!record.intake?.receivedAt || !Number.isFinite(new Date(record.intake.receivedAt).getTime()) || new Date(record.intake.receivedAt) > new Date()) return 'Confirm physical receipt through intake before repair work begins.';
  if (record.diagnosis?.unrepairable) return 'An unrepairable case cannot start repair work.';
  if (record.execution?.outcome && record.execution.outcome !== 'Pending') return 'A recorded repair outcome is read-only.';
  return '';
}
function requireEditable(record) { const reason = restriction(record); if (reason) fail(reason, 409); }

function tasksInput(input, oldTasks, now, makeId = randomUUID) {
  if (!Array.isArray(input) || input.length > 100) fail('Provide up to 100 repair tasks.');
  const seen = new Set();
  const tasks = input.map((task, index) => {
    only(task, ['id', 'title', 'status', 'notes', 'blockedReason'], 'task');
    if (task.id !== undefined && (typeof task.id !== 'string' || !task.id)) fail('Invalid task identifier.');
    const old = task.id ? oldTasks.find(item => item.id === task.id) : oldTasks[index]?.id ? undefined : oldTasks[index];
    if (task.id && !old) fail('Unknown task identifier. Refresh the case.', 409);
    const id = old?.id || makeId();
    if (seen.has(id)) fail('Duplicate task identifier.');
    seen.add(id);
    if (!['Pending', 'In progress', 'Done', 'Blocked'].includes(task.status)) fail('Choose a valid task status.');
    const result = {
      id, title: text(task.title, 'Task title', 300, true), status: task.status,
      notes: text(task.notes, 'Task notes', 4000),
      blockedReason: text(task.blockedReason, 'Blocking reason', 4000),
    };
    if (result.status === 'Blocked' && !result.blockedReason) fail('Give a reason for every blocked task.');
    if (result.status !== 'Blocked') result.blockedReason = '';
    const changed = !old || ['title', 'status', 'notes', 'blockedReason'].some(key => (old[key] || '') !== result[key]);
    return { ...result, updatedAt: changed ? now : old.updatedAt || now };
  });
  if (oldTasks.length > tasks.length || oldTasks.some((old, index) => old.id ? !seen.has(old.id) : !tasks[index])) fail('Recorded repair tasks cannot be deleted.');
  return tasks;
}

function appendAudit(execution, record, actor, event, now) {
  const log = execution.workLog || [];
  if (!Array.isArray(log) || log.length >= 1000) fail('Work history has reached its limit. Ask the manager to archive the case before continuing.', 409);
  execution.workLog = [...log, {
    recordedAt: now, event, recordedBy: String(actor._id), actorName: actor.fullName,
    actorRole: actor.role, assignedTechnician: String(record.assignedTechnician || ''),
    technician: execution.technician || '', quotationVersion: latest(record).version,
    progress: execution.progress || 0, stage: execution.stage || '',
    workNotes: execution.workNotes || '', delayReason: execution.delayReason || '',
    tasks: structuredClone(execution.tasks || []),
    checks: structuredClone(execution.checks || []), outcome: execution.outcome || 'Pending',
    outcomeReason: execution.outcomeReason || '', workRevision: execution.workRevision || 0,
  }];
  if (Buffer.byteLength(JSON.stringify(execution)) > 2 * 1024 * 1024) fail('Execution history is too large for another update. Ask the manager to archive it before continuing.', 409);
}
function workPatch(record, body, actor, technician, now = new Date()) {
  only(body, ['expectedVersion', 'execution'], 'request');
  checkVersion(record, body.expectedVersion);
  requireEditable(record);
  if (!STAFF.includes(actor.role)) fail('Only authorised repair staff can save work.', 403);
  if (actor.role === 'Technician' && String(record.assignedTechnician) !== String(actor._id)) fail('Repair case not found.', 404);
  if (!technician || technician.role !== 'Technician' || technician.isActive === false || String(technician._id) !== String(record.assignedTechnician)) fail('Assign an active Technician before saving repair work.', 409);
  only(body.execution, ['tasks', 'progress', 'workNotes', 'delayReason'], 'execution');
  const input = body.execution;
  if (!Number.isInteger(input.progress) || input.progress < 0 || input.progress > 100) fail('Progress must be a whole number between 0 and 100.');
  const previous = record.execution || {};
  const tasks = tasksInput(input.tasks, previous.tasks || [], now);
  if (!tasks.length) fail('Record at least one repair task before starting work.');
  if (input.progress === 100 && tasks.some(task => task.status !== 'Done')) fail('Complete all recorded tasks before setting progress to 100%.');
  const next = { ...previous, tasks, progress: input.progress,
    workNotes: text(input.workNotes, 'Work notes', 8000),
    delayReason: text(input.delayReason, 'Delay reason', 4000),
    technician: technician.fullName, stage: 'In repair', outcome: 'Pending',
  };
  const summary = value => JSON.stringify(['tasks', 'progress', 'workNotes', 'delayReason', 'technician', 'stage', 'outcome'].map(key => value[key]));
  // JSON serialisation treats persisted Date and ISO strings identically.
  if (record.status === 'In repair' && summary(previous) === summary(next)) return null;
  const inspected = invalidateChecks(next, record, actor, 'Repair work changed', now);
  appendAudit(inspected, record, actor, 'Work update', now);
  return { execution: inspected, status: 'In repair' };
}

function assignmentPatch(record, body, actor, technician, now = new Date()) {
  only(body, ['expectedVersion', 'technicianId'], 'assignment');
  checkVersion(record, body.expectedVersion);
  requireEditable(record);
  if (!['Manager', 'Admin'].includes(actor.role)) fail('Only Manager or Admin can assign repair work.', 403);
  if (!technician || technician.role !== 'Technician' || technician.isActive === false || String(technician._id) !== body.technicianId) fail('Choose an active Technician account.');
  if (String(record.assignedTechnician) === String(technician._id)) return null;
  const execution = { ...(record.execution || {}) };
  execution.technician = technician.fullName;
  const nextRecord = { ...record, assignedTechnician: technician._id };
  appendAudit(execution, nextRecord, actor, 'Technician assignment', now);
  execution.workLog.at(-1).previousTechnician = String(record.assignedTechnician || '');
  return { assignedTechnician: technician._id, execution };
}

function caseJson(record, user) {
  const staff = STAFF.includes(user.role);
  const execution = record.execution || {};
  const result = {
    _id: String(record._id), __v: version(record), caseNumber: record.caseNumber,
    device: { category: record.device?.category, brand: record.device?.brand, model: record.device?.model },
    status: record.status, updatedAt: record.updatedAt,
    assignedTechnician: record.assignedTechnician ? String(record.assignedTechnician) : '',
    execution: { progress: execution.progress || 0, stage: execution.stage || '', outcome: execution.outcome || 'Pending',
      outcomeReason: execution.outcomeReason || '', closedAt: execution.closedAt, readyForReturnAt: execution.readyForReturnAt },
    permissions: { canAssign: ['Manager', 'Admin'].includes(user.role) && !restriction(record),
      canUpdate: staff && !restriction(record) && Boolean(record.assignedTechnician),
      canRequestRequote: ['Manager', 'Admin'].includes(user.role) && !restriction(record),
      canInspect: staff && !restriction(record) && Boolean(record.assignedTechnician),
      canConsume: staff && !restriction(record) && Boolean(record.assignedTechnician),
      canClose: staff && !restriction(record) && Boolean(record.assignedTechnician),
      readOnlyReason: staff ? restriction(record) : '' },
  };
  if (staff) {
    result.customer = { name: record.customer?.name || '' };
    result.device.reportedFaults = record.device?.reportedFaults || '';
    result.diagnosis = { findings: record.diagnosis?.findings || '', recommendedWork: record.diagnosis?.recommendedWork || '' };
    const quote = latest(record);
    result.authorisedWork = quote ? { version: quote.version, status: quote.status, scope: quote.scope || '', items: quote.items || [] } : null;
    result.execution = { ...result.execution, technician: execution.technician || '',
      tasks: execution.tasks || [], workNotes: execution.workNotes || '', delayReason: execution.delayReason || '', workLog: execution.workLog || [],
      checks: checksFor(execution), checkHistory: execution.checkHistory || [], partsUsed: execution.partsUsed || [],
      workRevision: execution.workRevision || 0, inspectionCurrent: inspectionCurrent(record),
      checksRecordedAt: execution.checksRecordedAt, checksRecordedBy: execution.checksRecordedBy };
  }
  return result;
}



// Required baseline tests are retained alongside any device/repair-specific tests.
const checkKey = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
function checksFor(execution = {}) {
  const saved = execution.checks || [];
  return [...saved, ...REQUIRED_CHECKS.filter(name => !saved.some(check => checkKey(check.name) === checkKey(name))).map(name => ({ name, result: 'Pending', notes: '' }))];
}
function inspectionCurrent(record) {
  const execution = record.execution || {};
  return Number.isSafeInteger(execution.checksWorkRevision) && execution.checksWorkRevision === (execution.workRevision || 0) && execution.checksQuotationVersion === latest(record)?.version;
}
function requireTechnician(record, actor, technician) {
  if (!STAFF.includes(actor.role)) fail('Only authorised repair staff can save work.', 403);
  if (actor.role === 'Technician' && String(record.assignedTechnician) !== String(actor._id)) fail('Repair case not found.', 404);
  if (!technician || technician.isActive === false || technician.role !== 'Technician' || String(technician._id) !== String(record.assignedTechnician)) fail('Assign an active Technician before continuing.', 409);
}
function archiveChecks(execution, record, actor, reason, now) {
  const checks = execution.checks || [];
  if (!checks.some(check => check.result !== 'Pending')) return execution.checkHistory || [];
  const history = execution.checkHistory || [];
  if (!Array.isArray(history) || history.length >= 200) fail('Inspection history has reached its limit. Ask the manager to archive it before continuing.', 409);
  return [...history, { checks: structuredClone(checks), recordedAt: now, reason,
    recordedBy: String(actor._id), actorName: actor.fullName,
    quotationVersion: execution.checksQuotationVersion || latest(record)?.version,
    workRevision: execution.checksWorkRevision ?? execution.workRevision ?? 0,
    inspectedAt: execution.checksRecordedAt, inspectedBy: execution.checksRecordedBy, complete: checks.every(check => check.result !== 'Pending') }];
}
function invalidateChecks(execution, record, actor, reason, now) {
  return { ...execution, checkHistory: archiveChecks(execution, record, actor, reason, now),
    checks: checksFor(execution).map(check => ({ name: check.name, result: 'Pending', notes: '' })),
    workRevision: (execution.workRevision || 0) + 1,
    checksWorkRevision: null, checksQuotationVersion: null, checksRecordedAt: null, checksRecordedBy: null };
}
function qualityPatch(record, body, actor, technician, now = new Date()) {
  only(body, ['expectedVersion', 'checks'], 'quality request');
  checkVersion(record, body.expectedVersion); requireEditable(record); requireTechnician(record, actor, technician);
  const execution = record.execution || {};
  if (!['In repair', 'Quality check'].includes(record.status) || execution.progress !== 100 || !execution.tasks?.length || execution.tasks.some(task => task.status !== 'Done')) fail('Save completed repair tasks and progress 100% before quality verification.', 409);
  if (!Array.isArray(body.checks) || !body.checks.length || body.checks.length > 50) fail('Provide a quality checklist with up to 50 tests.');
  const old = checksFor(execution), seen = new Set();
  const checks = body.checks.map(input => {
    only(input, ['name', 'result', 'notes'], 'quality check');
    const name = text(input.name, 'Quality check name', 200, true), key = checkKey(name);
    if (seen.has(key)) fail('Quality check names must be unique.');
    seen.add(key);
    if (!['Pending', 'Pass', 'Fail'].includes(input.result)) fail('Use Pending, Pass or Fail for each quality result.');
    const notes = text(input.notes, 'Supporting test notes', 4000, input.result !== 'Pending');
    const saved = old.find(check => checkKey(check.name) === key);
    if (saved && saved.name !== name) fail('Recorded quality checks cannot be renamed. Add another check instead.');
    const unchanged = inspectionCurrent(record) && saved?.result === input.result && (saved?.notes || '') === notes;
    return { name, result: input.result, notes,
      ...(input.result !== 'Pending' ? { inspectedAt: unchanged ? saved.inspectedAt || now : now, inspectedBy: unchanged ? saved.inspectedBy || String(actor._id) : String(actor._id) } : {}) };
  });
  if (old.some(check => !seen.has(checkKey(check.name)))) fail('Keep every required and previously recorded quality check.');
  const summary = values => JSON.stringify(values.map(({ name, result, notes }) => ({ name, result, notes: notes || '' })));
  if (record.status === 'Quality check' && inspectionCurrent(record) && summary(checks) === summary(execution.checks || [])) return null;
  const next = { ...execution, checks, checkHistory: archiveChecks(execution, record, actor, 'Inspection results updated', now),
    checksWorkRevision: execution.workRevision || 0, checksQuotationVersion: latest(record).version,
    checksRecordedAt: now, checksRecordedBy: String(actor._id), stage: 'Quality check', technician: technician.fullName };
  appendAudit(next, record, actor, 'Quality verification', now);
  return { execution: next, status: 'Quality check' };
}
function outcomePatch(record, body, actor, technician, now = new Date()) {
  only(body, ['expectedVersion', 'outcome', 'reason'], 'outcome request');
  checkVersion(record, body.expectedVersion); requireEditable(record); requireTechnician(record, actor, technician);
  if (!['Repaired', 'Unsuccessful', 'Unrepairable'].includes(body.outcome)) fail('Choose a valid final repair outcome.');
  const execution = record.execution || {};
  const reason = text(body.reason, 'Closure reason', 4000, body.outcome !== 'Repaired');
  if (body.outcome === 'Repaired') {
    const checks = checksFor(execution);
    if (record.status !== 'Quality check' || !inspectionCurrent(record) || !execution.tasks?.length || execution.tasks.some(task => task.status !== 'Done') || execution.progress !== 100 || checks.some(check => check.result !== 'Pass' || !check.notes?.trim())) fail('Complete every task and pass every required quality check for the current approved work before marking ready for return.', 409);
  }
  const next = { ...execution, outcome: body.outcome, outcomeReason: body.outcome === 'Repaired' ? '' : reason,
    closedAt: now, closedBy: String(actor._id), technician: technician.fullName };
  if (body.outcome === 'Repaired') { next.readyForReturnAt = now; next.completedAt = now; }
  appendAudit(next, record, actor, 'Final repair outcome', now);
  return { execution: next, status: body.outcome === 'Repaired' ? 'Ready for return' : body.outcome === 'Unsuccessful' ? 'Repair unsuccessful' : 'Closed - unrepairable' };
}
function requotePatch(record, body, actor, now = new Date()) {
  only(body, ['expectedVersion', 'reason'], 'quotation handoff');
  if (!['Manager', 'Admin'].includes(actor.role)) fail('Only Manager or Admin can pause work for a revised quotation.', 403);
  checkVersion(record, body.expectedVersion); requireEditable(record);
  const reason = text(body.reason, 'Reason for revised quotation', 4000, true);
  const execution = invalidateChecks({ ...(record.execution || {}), requotationReason: reason,
    requotationRequestedAt: now, requotationRequestedBy: String(actor._id) }, record, actor, 'Paused for revised quotation', now);
  appendAudit(execution, record, actor, 'Revised quotation requested', now);
  execution.workLog.at(-1).reason = reason;
  // F1 permits quotation revisions in Assessing. F5 refuses all work until the
  // new quote has been issued and accepted through the existing F1 workflow.
  return { execution, status: 'Assessing' };
}
module.exports = { scope, version, checkVersion, restriction, caseJson, workPatch, assignmentPatch, only, fail, text,
  latest, requireEditable, requireTechnician, appendAudit, invalidateChecks, checksFor, inspectionCurrent,
  qualityPatch, outcomePatch, requotePatch, REQUIRED_CHECKS };
