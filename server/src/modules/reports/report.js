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
  if (!['received', 'partsCost', 'turnaround'].includes(sort)) fail('Invalid record order.');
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
function completed(checks) {
  return Array.isArray(checks) && checks.length > 0 && checks.every(c => c && ['Pass', 'Fail'].includes(c.result));
}
function firstInspection(record, now) {
  const e = record.execution || {}, r = record.rework || {};
  const snapshots = [...(e.checkHistory || []), ...(r.source ? [r.source] : []),
    ...(r.attempts || []).map(a => ({ ...a, inspectedAt: a.completedAt })),
    { checks: e.checks, inspectedAt: e.checksRecordedAt }];
  const inspections = snapshots.filter(s => completed(s.checks) && s.complete !== false);
  // An undated completed inspection prevents us from claiming which inspection was first.
  if (inspections.some(s => !Number.isFinite(time(s.inspectedAt)) || time(s.inspectedAt) > now)) return { result: null, unknown: true };
  inspections.sort((a, b) => time(a.inspectedAt) - time(b.inspectedAt));
  if (!inspections.length) return { result: null, unknown: false };
  const earliest = time(inspections[0].inspectedAt);
  const first = inspections.filter(s => time(s.inspectedAt) === earliest);
  return { result: first.every(s => s.checks.every(c => c.result === 'Pass')) ? 'Pass' : 'Fail', unknown: false };
}
function readyTime(record, now) {
  const e = record.execution || {}, start = time(record.intake?.receivedAt);
  const value = e.outcome === 'Repaired' ? e.readyForReturnAt :
    ['Unsuccessful', 'Unrepairable'].includes(e.outcome) ? e.closedAt : null;
  const end = time(value);
  return Number.isFinite(start) && end >= start && end <= now ? end : null;
}
function sum(values) {
  const total = values.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total)) throw Object.assign(new Error('Report total exceeds supported money precision.'), { statusCode: 422 });
  return total;
}
function money(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const n = Math.round(value * 100);
  return Number.isSafeInteger(n) && Math.abs(n / 100 - value) < 0.000001 ? n : null;
}
function caseRow(record, names, now) {
  const e = record.execution || {}, ready = readyTime(record, now), inspection = firstInspection(record, now);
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
    turnaroundHours: ready === null ? null : (ready - time(record.intake.receivedAt)) / 3600000,
    completedRepair: state === 'Repaired' && ready !== null, waiting, blocked,
    acceptedQuotations: new Set(accepted.map(q => q.version)).size,
    approvedCase: accepted.length > 0, firstInspection: inspection.result, qualityUnknown: inspection.unknown,
    payments: [], parts: [], paymentPaisa: 0, partsCostPaisa: 0, excludedParts: 0 };
}
function build(records, invoices, payments, users, f, now = Date.now()) {
  const names = new Map(users.map(u => [String(u._id), u.fullName]));
  const selected = records.filter(r => matches(r, f, now));
  const rows = selected.map(r => caseRow(r, names, now));
  const byId = new Map(rows.map(r => [r.id, r]));
  const invoiceMap = new Map(invoices.filter(i => byId.has(String(i.repairCase))).map(i => [String(i._id), i]));
  const candidates = payments.filter(p => invoiceMap.has(String(p.invoice)) && p.status === 'Success');
  const groups = new Map();
  for (const p of candidates) {
    const key = p.transactionId;
    if (!key) continue;
    const group = groups.get(key) || []; group.push(p); groups.set(key, group);
  }
  let excludedPayments = candidates.filter(p => !p.transactionId).length;
  const seenGateway = new Set();
  for (const group of groups.values()) {
    const p = group[0], invoice = invoiceMap.get(String(p.invoice));
    if (group.some(x => String(x.invoice) !== String(p.invoice) || x.amountPaisa !== p.amountPaisa || x.currency !== p.currency)) { excludedPayments += group.length; continue; }
    const valid = p.currency === 'BDT' && invoice.currency === 'BDT' &&
      Number.isSafeInteger(p.amountPaisa) && p.amountPaisa > 0 &&
      Number.isFinite(time(p.paidAt)) && time(p.paidAt) <= now &&
      ['Cash', 'Bank Transfer', 'SSLCOMMERZ'].includes(p.paymentMethod) &&
      (p.paymentMethod !== 'SSLCOMMERZ' || (Number.isFinite(time(p.verifiedAt)) && time(p.verifiedAt) <= now));
    if (!valid || (p.gatewayTransactionId && seenGateway.has(p.gatewayTransactionId))) { excludedPayments += group.length; continue; }
    if (p.gatewayTransactionId) seenGateway.add(p.gatewayTransactionId);
    byId.get(String(invoice.repairCase)).payments.push({ id: String(p._id), invoiceId: String(invoice._id),
      invoiceNumber: invoice.invoiceNumber || String(invoice._id), transactionId: p.transactionId,
      method: p.paymentMethod, paidAt: p.paidAt, amountPaisa: p.amountPaisa });
  }
  selected.forEach(record => {
    const row = byId.get(String(record._id)), seen = new Set();
    for (const part of record.execution?.partsUsed || []) {
      const key = part.operationId || (part._id ? String(part._id) : null);
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      const unit = money(part.unitCost);
      if (unit === null || !Number.isSafeInteger(part.quantity) || part.quantity < 1 || !Number.isSafeInteger(unit * part.quantity) ||
        !Number.isFinite(time(part.consumedAt)) || time(part.consumedAt) > now) { row.excludedParts++; continue; }
      row.parts.push({ operationId: key, name: part.partName || part.stockCode || 'Recorded part', quantity: part.quantity,
        unitCostPaisa: unit, costPaisa: unit * part.quantity, consumedAt: part.consumedAt, rework: Boolean(part.reworkId) });
    }
    row.partsCostPaisa = sum(row.parts.map(p => p.costPaisa));
    row.paymentPaisa = sum(row.payments.map(p => p.amountPaisa));
  });
  rows.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id));
  if (f.sort === 'partsCost') rows.sort((a, b) => b.partsCostPaisa - a.partsCostPaisa || a.id.localeCompare(b.id));
  if (f.sort === 'turnaround') rows.sort((a, b) => (b.turnaroundHours ?? -1) - (a.turnaroundHours ?? -1) || a.id.localeCompare(b.id));
  const inspected = rows.filter(r => r.firstInspection), turnaround = rows.filter(r => r.turnaroundHours !== null);
  const summary = { receivedCases: rows.length, approvedQuotations: sum(rows.map(r => r.acceptedQuotations)),
    approvedCases: rows.filter(r => r.approvedCase).length, completedRepairs: rows.filter(r => r.completedRepair).length,
    waitingCases: rows.filter(r => r.waiting).length, blockedCases: rows.filter(r => r.blocked).length,
    inspectedCases: inspected.length, firstPassCases: inspected.filter(r => r.firstInspection === 'Pass').length,
    firstPassRate: inspected.length ? inspected.filter(r => r.firstInspection === 'Pass').length / inspected.length * 100 : null,
    turnaroundCases: turnaround.length, averageTurnaroundHours: turnaround.length ? turnaround.reduce((n, r) => n + r.turnaroundHours, 0) / turnaround.length : null,
    collectedPaisa: sum(rows.map(r => r.paymentPaisa)), partsCostPaisa: sum(rows.map(r => r.partsCostPaisa)) };
  const groupsBy = field => [...new Set(rows.map(r => r[field]))].map(name => {
    const group = rows.filter(r => r[field] === name);
    return { name, cases: group.length, completed: group.filter(r => r.completedRepair).length,
      blocked: group.filter(r => r.blocked).length, collectedPaisa: sum(group.map(r => r.paymentPaisa)), partsCostPaisa: sum(group.map(r => r.partsCostPaisa)) };
  });
  return { filters: f, generatedAt: new Date(now).toISOString(), timezone: 'Asia/Dhaka', basis: 'Physical receipt cohort; lifetime recorded activity through generatedAt.',
    summary, byCategory: groupsBy('category'), byTechnician: groupsBy('technician'),
    warnings: { unknownInspectionOrder: rows.filter(r => r.qualityUnknown).length,
      missingReadyTimestamp: rows.filter(r => ['Repaired', 'Unsuccessful', 'Unrepairable'].includes(r.outcome) && r.readyAt === null).length,
      excludedParts: sum(rows.map(r => r.excludedParts)), excludedPayments },
    rows };
}
module.exports = { filters, matches, build, firstInspection, readyTime };
