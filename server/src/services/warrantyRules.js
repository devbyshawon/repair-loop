const { checksFor, inspectionCurrent } = require('../modules/execution/workflow');
const DAY = 86400000;
const STATUSES = ['Submitted', 'FollowUp', 'Resolved', 'Closed', 'Withdrawn'];
const MANAGERS = ['Manager', 'Admin'];
const VIEWERS = ['Customer', ...MANAGERS, 'Technician'];
function fail(message, statusCode = 400) { throw Object.assign(new Error(message), { statusCode, status: statusCode }); }
function only(value, fields, name = 'request') {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) fail(`Supply only supported ${name} fields.`);
}
function text(value, name, max = 4000, required = true) {
  if (!required && value === undefined) return '';
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) fail(`${name} must contain ${required ? '1' : '0'} to ${max} characters.`);
  return value.trim();
}
function version(value, name = 'expectedVersion') {
  if (!Number.isSafeInteger(value) || value < 0) fail(`Provide ${name} as a non-negative integer.`);
  return value;
}
function days(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1095) fail('Warranty duration must be a whole number from 0 to 1095 days.');
  return value;
}
function date(value, name) {
  if (!value || !['string', 'object'].includes(typeof value) || !Number.isFinite(new Date(value).getTime())) fail(`${name} is missing or invalid.`, 409);
  return new Date(value);
}
function normal(value) { return String(value || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function itemsSnapshot(items, total) {
  if (!Array.isArray(items) || !items.length || items.length > 50) fail('The delivered quotation has no valid itemised scope.', 409);
  let cents = 0;
  const clean = items.map(item => {
    if (!['Part', 'Labour'].includes(item.type) || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000000 || typeof item.unitPrice !== 'number' || !Number.isFinite(item.unitPrice) || item.unitPrice < 0 || item.unitPrice > 1000000000 || Math.abs(item.unitPrice * 100 - Math.round(item.unitPrice * 100)) > 0.00001) fail('The delivered quotation contains invalid amounts.', 409);
    cents += Math.round(item.unitPrice * 100) * item.quantity;
    if (!Number.isSafeInteger(cents)) fail('The delivered quotation total is too large.', 409);
    return { description: text(item.description, 'Original item description', 500), type: item.type, quantity: item.quantity, unitPrice: item.unitPrice };
  });
  if (typeof total !== 'number' || !Number.isFinite(total) || total < 0 || Math.abs(total * 100 - Math.round(total * 100)) > 0.00001 || Math.round(total * 100) !== cents) fail('The delivered quotation total does not match its items.', 409);
  return clean;
}
function completedRepair(record, now = new Date()) {
  const e = record.execution || {};
  return record.intake?.receivedAt && new Date(record.intake.receivedAt) <= now &&
    record.status === 'Ready for return' && e.outcome === 'Repaired' && !record.diagnosis?.unrepairable &&
    e.progress === 100 && Array.isArray(e.tasks) && e.tasks.length > 0 && e.tasks.every(t => t.status === 'Done') &&
    inspectionCurrent(record) && Array.isArray(e.checks) && e.checks.length <= 50 &&
    checksFor(e).every(c => c.result === 'Pass' && typeof c.notes === 'string' && c.notes.trim()) &&
    e.closedAt && new Date(e.closedAt) <= now && e.readyForReturnAt && new Date(e.readyForReturnAt) <= now;
}
function sourceSnapshot(record, task, now = new Date()) {
  const t = record.transport || {};
  if (record.warrantyFollowup) fail('Use the original delivered repair when requesting further support under that warranty.', 409);
  if (!record.customerUser || !completedRepair(record, now) || t.deliveredOutcome !== 'Repaired') fail('A repair warranty requires successfully completed repair work and passed quality checks; an unrepaired return creates no repair warranty.', 409);
  const delivered = date(t.returnDeliveredAt, 'Original return delivery date');
  if (delivered > now || delivered < date(record.execution.closedAt, 'Original repair completion date')) fail('The original delivery date is inconsistent with repair completion.', 409);
  if (!task || task.type !== 'RepairReturn' || task.sourceFamily !== 'Repair' || task.status !== 'Completed' || String(task.sourceId) !== String(record._id) || String(task.customer) !== String(record.customerUser) || String(task._id) !== String(t.returnTask) || date(task.completedAt, 'Transport completion date').getTime() !== delivered.getTime()) fail('A matching completed F15 repair-return task is required.', 409);
  const quote = record.quotations?.find(q => q.version === t.quotationVersion);
  if (!quote || quote.status !== 'Accepted' || !Number.isSafeInteger(quote.version) || quote.version < 1 || record.quotations.at(-1)?.version !== quote.version) fail('The delivered, accepted quotation needs reconciliation before a claim can be submitted.', 409);
  if (typeof t.warrantyTerms !== 'string' || t.warrantyTerms !== quote.warrantyTerms || (t.repairScope !== undefined && t.repairScope !== quote.scope)) fail('The original warranty terms changed after delivery. Ask staff to reconcile the source record.', 409);
  const duration = Object.hasOwn(t, 'warrantyDurationDays') ? t.warrantyDurationDays : quote.warrantyDurationDays ?? null;
  if (duration !== null) days(duration);
  if (t.warrantyDurationDays !== undefined && t.warrantyDurationDays !== null && quote.warrantyDurationDays !== undefined && quote.warrantyDurationDays !== null && t.warrantyDurationDays !== quote.warrantyDurationDays) fail('The agreed warranty duration changed after delivery.', 409);
  return { originalCase: String(record._id), caseNumber: text(record.caseNumber, 'Original case number', 100), customer: String(record.customerUser),
    deliveryTask: String(task._id), deliveredAt: delivered.toISOString(), repairedAt: new Date(record.execution.closedAt).toISOString(),
    quotationVersion: quote.version, originalScope: text(quote.scope, 'Original scope'), warrantyTerms: text(t.warrantyTerms, 'Original warranty terms'),
    agreedDurationDays: duration, quotationTotal: quote.total, items: itemsSnapshot(quote.items, quote.total),
    device: { category: record.device?.category || '', brand: record.device?.brand || '', model: record.device?.model || '', serialNumber: record.device?.serialNumber || '', accessories: record.device?.accessories || [] } };
}
function assessment(source, submittedAt, body) {
  const covered = body.decision === 'Covered';
  if (!['Covered', 'NotCovered'].includes(body.decision)) fail('Choose Covered or NotCovered.');
  const reason = text(body.reason, 'Coverage decision explanation');
  const scopeAssessment = text(body.scopeAssessment, 'How the recurring fault relates to the original repair');
  let duration = source.agreedDurationDays;
  const basis = text(body.durationBasis, 'Warranty duration evidence', 2000, duration === null && covered);
  if (duration !== null && body.agreedDurationDays !== undefined && body.agreedDurationDays !== duration) fail('Use the duration agreed in the original delivered quotation.');
  if (duration === null && body.agreedDurationDays !== undefined && body.agreedDurationDays !== null) {
    duration = days(body.agreedDurationDays);
    if (!basis || body.existingTermsConfirmed !== true) fail('For legacy text-only terms, explain the originally agreed duration and confirm it matches the original terms.');
  }
  if (covered && (duration === null || duration === 0)) fail('Coverage requires a documented, positive originally agreed warranty duration.');
  const start = date(source.deliveredAt, 'Original delivery date');
  const filed = date(submittedAt, 'Claim submission date');
  const expiresAt = duration === null ? null : new Date(start.getTime() + days(duration) * DAY);
  const withinWarranty = duration === null ? null : filed >= start && filed < expiresAt;
  if (covered && !withinWarranty) fail('This claim was submitted outside the originally agreed warranty period.', 409);
  const indices = body.coveredItemIndices ?? [];
  if (!Array.isArray(indices) || indices.length > 50 || indices.some(i => !Number.isInteger(i) || i < 0 || i >= source.items.length) || new Set(indices).size !== indices.length) fail('Select valid, distinct original quotation items.');
  if (covered && (body.withinOriginalScope !== true || !indices.length)) fail('Confirm original-scope coverage and select the covered original work items.');
  if (!covered && indices.length) fail('A NotCovered decision cannot waive covered items.');
  const coveredScope = text(body.coveredScope, 'Covered follow-up scope', 4000, covered);
  const coveredItems = covered ? indices.map(i => ({ ...source.items[i], originalIndex: i, originalUnitPrice: source.items[i].unitPrice, unitPrice: 0 })) : [];
  const seen = new Set();
  for (const item of coveredItems) { const key = `${item.type}:${normal(item.description)}`; if (seen.has(key)) fail('Duplicate covered item descriptions need source clarification.'); seen.add(key); }
  return { decision: body.decision, reason, scopeAssessment, agreedDurationDays: duration, durationBasis: basis,
    durationSource: source.agreedDurationDays === null ? 'Recorded from original text terms' : 'Delivered quotation',
    withinWarranty, expiresAt, coveredScope: covered ? coveredScope : '', coveredItems };
}
function validateCoveredQuotation(record, quotation) {
  const followup = record.warrantyFollowup;
  if (followup?.mode !== 'Covered') return;
  if (!Array.isArray(quotation.items)) fail('The covered follow-up needs itemised quotation lines.', 409);
  for (const item of followup.coveredItems || []) {
    const rows = quotation.items.filter(row => row.type === item.type && normal(row.description) === normal(item.description));
    if (rows.length !== 1 || rows[0].unitPrice !== 0 || rows[0].quantity < item.quantity) fail('Every covered original work item must remain in the quotation with its covered quantity at zero charge. Quote additional work separately.');
  }
}
function closureOutcome(record, now = new Date()) {
  if (completedRepair(record, now)) return { outcome: 'Repaired', caseStatus: record.status, completedAt: new Date(record.execution.closedAt) };
  const e = record.execution || {};
  if (record.status === 'Repair unsuccessful' && e.outcome === 'Unsuccessful' && e.closedAt && new Date(e.closedAt) <= now && e.outcomeReason?.trim()) return { outcome: 'Unsuccessful', caseStatus: record.status, completedAt: new Date(e.closedAt) };
  if (record.status === 'Closed - unrepairable' && ((e.outcome === 'Unrepairable' && e.closedAt && new Date(e.closedAt) <= now && e.outcomeReason?.trim()) || (record.diagnosis?.unrepairable && record.diagnosis.unrepairableReason?.trim() && record.intake?.receivedAt))) return { outcome: 'Unrepairable', caseStatus: record.status, completedAt: e.closedAt ? new Date(e.closedAt) : now };
  if (['Submitted', 'Received', 'Assessing', 'Awaiting approval', 'Quotation rejected'].includes(record.status) && !(record.quotations || []).some(q => q.status === 'Accepted') && !e.workLog?.length && !e.partsUsed?.length && (!e.outcome || e.outcome === 'Pending')) return { outcome: 'NotProceeding', caseStatus: record.status, completedAt: now };
  fail('Complete the existing repair/quality workflow, or record its unsuccessful/unrepairable outcome, before closing this claim.', 409);
}
function pagination(query) {
  only(query, ['page', 'limit', 'status'], 'history filter');
  const integer = (value, fallback, max) => { if (value === undefined) return fallback; if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > max) fail('Invalid pagination.'); return Number(value); };
  const status = query.status ?? 'All'; if (!['All', ...STATUSES].includes(status)) fail('Invalid claim status.');
  return { page: integer(query.page, 1, 100000), limit: integer(query.limit, 10, 50), status };
}
module.exports = { DAY, STATUSES, MANAGERS, VIEWERS, fail, only, text, version, days, date, itemsSnapshot, completedRepair, sourceSnapshot, assessment, validateCoveredQuotation, closureOutcome, pagination };
