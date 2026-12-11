const { randomUUID } = require('node:crypto');

const STAFF = ['Manager', 'Admin', 'Technician'];
const ACTIVE_STATES = ['Approved', 'In repair'];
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
  if (!ACTIVE_STATES.includes(record.status)) return 'Repair work requires an Approved or In repair case. Quality verification and closure belong to the next stage.';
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
  appendAudit(next, record, actor, 'Work update', now);
  return { execution: next, status: 'In repair' };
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
    execution: { progress: execution.progress || 0, stage: execution.stage || '', outcome: execution.outcome || 'Pending' },
    permissions: { canAssign: ['Manager', 'Admin'].includes(user.role) && !restriction(record),
      canUpdate: staff && !restriction(record) && Boolean(record.assignedTechnician),
      readOnlyReason: staff ? restriction(record) : '' },
  };
  if (staff) {
    result.customer = { name: record.customer?.name || '' };
    result.device.reportedFaults = record.device?.reportedFaults || '';
    result.diagnosis = { findings: record.diagnosis?.findings || '', recommendedWork: record.diagnosis?.recommendedWork || '' };
    const quote = latest(record);
    result.authorisedWork = quote ? { version: quote.version, status: quote.status, scope: quote.scope || '', items: quote.items || [] } : null;
    result.execution = { ...result.execution, technician: execution.technician || '',
      tasks: execution.tasks || [], workNotes: execution.workNotes || '', delayReason: execution.delayReason || '', workLog: execution.workLog || [] };
  }
  return result;
}

module.exports = { scope, version, checkVersion, restriction, caseJson, workPatch, assignmentPatch, only, fail };
