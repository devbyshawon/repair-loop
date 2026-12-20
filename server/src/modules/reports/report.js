const DAY = 86400000;
const OUTCOMES = ['Pending', 'Rework pending', 'Repaired', 'Unsuccessful', 'Unrepairable'];
const fail = message => { throw Object.assign(new Error(message), { statusCode: 400 }); };
const time = value => value ? new Date(value).getTime() : NaN;
const normal = value => String(value || '').trim().toLowerCase();
const dayString = value => new Date(value + 6 * 3600000).toISOString().slice(0, 10);
function filters(query, now = Date.now()) {
  const keys = ['from', 'to', 'category', 'model', 'technician', 'outcome', 'page', 'sort'];
  if (Object.keys(query).some(key => !keys.includes(key))) fail('Unknown report filter.');
  for (const value of Object.values(query)) if (typeof value !== 'string') fail('Use one text value per filter.');
  const to = query.to || dayString(now), from = query.from || dayString(now - 29 * DAY);
  const date = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) fail('Use a real YYYY-MM-DD date.');
    return Date.parse(value + 'T00:00:00+06:00');
  };
  let start, end;
  try { start = date(from); end = date(to) + DAY; } catch (e) { if (e.statusCode) throw e; fail('Invalid date.'); }
  if (start >= end || end - start > 366 * DAY) fail('Choose an ordered date range of at most 366 days.');
  const { category = '', model = '', technician = '', outcome = '', page = '1', sort = 'received' } = query;
  if (category.length > 100 || model.length > 150) fail('Filter text is too long.');
  if (technician && !/^[a-f\d]{24}$/i.test(technician)) fail('Invalid technician ID.');
  if (!['received'].includes(sort)) fail('Invalid record order.');
  if (outcome && !OUTCOMES.includes(outcome)) fail('Invalid repair outcome.');
  if (!/^[1-9]\d{0,5}$/.test(page)) fail('Invalid page.');
  return { from, to, start, end, category: category.trim(), model: model.trim(), technician: technician.toLowerCase(), outcome, sort, page: Number(page) };
}
function outcome(record) { return record.execution?.outcome || 'Pending'; }
function matches(record, f, now) {
  const received = time(record.intake?.receivedAt);
  return received >= f.start && received < f.end && received <= now &&
    (!f.category || normal(record.device?.category) === normal(f.category)) &&
    (!f.model || normal(record.device?.model) === normal(f.model)) &&
    (!f.technician || String(record.assignedTechnician) === f.technician) &&
    (!f.outcome || outcome(record) === f.outcome);
}
function readyTime(record, now) {
  const e = record.execution || {}, start = time(record.intake?.receivedAt);
  const value = e.outcome === 'Repaired' ? e.readyForReturnAt :
    ['Unsuccessful', 'Unrepairable'].includes(e.outcome) ? e.closedAt : null;
  const end = time(value);
  return Number.isFinite(start) && end >= start && end <= now ? end : null;
}
function caseRow(record, names, now) {
  const e = record.execution || {}, ready = readyTime(record, now);
  const state = outcome(record);
  const closed = ['Repaired', 'Unsuccessful', 'Unrepairable'].includes(state) ||
    ['Closed - unrepairable', 'Quotation rejected', 'Delivered', 'Cancelled'].includes(record.status);
  const blocked = !closed && ((e.tasks || []).some(t => t.status === 'Blocked') ||
    (record.rework?.tasks || []).some(t => t.status === 'Blocked') || Boolean(e.delayReason?.trim()));
  const waiting = !closed && ['Submitted', 'Requested', 'Pending', 'Received', 'Awaiting pickup', 'Awaiting receipt', 'Assessing', 'Awaiting approval', 'Approved', 'Quality check'].includes(record.status);
  const accepted = (record.quotations || []).filter(q => q.status === 'Accepted' && Number.isSafeInteger(q.version) && q.version > 0);
  return { id: String(record._id), caseNumber: record.caseNumber || String(record._id),
    category: record.device?.category || 'Unspecified', brand: record.device?.brand || '', model: record.device?.model || 'Unspecified',
    technicianId: record.assignedTechnician ? String(record.assignedTechnician) : '',
    technician: names.get(String(record.assignedTechnician)) || e.technician || 'Unassigned / unavailable',
    status: record.status || 'Unspecified', outcome: state,
    receivedAt: new Date(record.intake.receivedAt).toISOString(),
    readyAt: ready === null ? null : new Date(ready).toISOString(),
    completedRepair: state === 'Repaired' && ready !== null, waiting, blocked,
    acceptedQuotations: new Set(accepted.map(q => q.version)).size,
    approvedCase: accepted.length > 0 };
}
function build(records, users, f, now = Date.now()) {
  const names = new Map(users.map(u => [String(u._id), u.fullName]));
  const rows = records.filter(r => matches(r, f, now)).map(r => caseRow(r, names, now));
  rows.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id));
  const summary = { receivedCases: rows.length,
    approvedQuotations: rows.reduce((n, r) => n + r.acceptedQuotations, 0),
    approvedCases: rows.filter(r => r.approvedCase).length,
    completedRepairs: rows.filter(r => r.completedRepair).length,
    waitingCases: rows.filter(r => r.waiting).length,
    blockedCases: rows.filter(r => r.blocked).length };
  const groupsBy = field => [...new Set(rows.map(r => r[field]))].map(name => {
    const group = rows.filter(r => r[field] === name);
    return { name, cases: group.length, completed: group.filter(r => r.completedRepair).length,
      blocked: group.filter(r => r.blocked).length };
  });
  return { filters: f, generatedAt: new Date(now).toISOString(), timezone: 'Asia/Dhaka',
    basis: 'Physical receipt cohort; current recorded case activity.',
    summary, byCategory: groupsBy('category'), byTechnician: groupsBy('technician'), rows };
}
module.exports = { filters, matches, build, readyTime };
