const { fail, requireText, keys, checkVersion } = require('./intakeValidation');
const { days, validateCoveredQuotation } = require('../services/warrantyRules');

const QUOTATION_STATES = ['Submitted', 'Received', 'Assessing', 'Awaiting approval', 'Quotation rejected', 'Approved'];
const latestQuote = record => record.quotations?.[record.quotations.length - 1];
const canQuote = record => QUOTATION_STATES.includes(record.status) && !record.diagnosis?.unrepairable;

function quotationInput(body, now = new Date()) {
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) fail('Add between 1 and 50 quotation items.');
  let cents = 0;
  const items = body.items.map(item => {
    keys(item, ['description', 'type', 'quantity', 'unitPrice'], 'quotation item');
    if (!['Part', 'Labour'].includes(item.type)) fail('Each item must be a Part or Labour.');
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000000) fail('Quantities must be positive whole numbers, at most 1000000.');
    const price = item.unitPrice;
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 1000000000 || Math.abs(price * 100 - Math.round(price * 100)) > 0.00001) fail('Prices must be non-negative amounts with at most two decimal places.');
    cents += Math.round(price * 100) * item.quantity;
    if (!Number.isSafeInteger(cents) || cents > 100000000000000) fail('Quotation total is too large.');
    return { description: requireText(item.description, 'Item description', 500), type: item.type, quantity: item.quantity, unitPrice: price };
  });
  const validUntil = new Date(body.validUntil);
  if (typeof body.validUntil !== 'string' || !Number.isFinite(validUntil.getTime()) || validUntil <= now) fail('Choose a quotation validity date in the future.');
  const warrantyDurationDays = body.warrantyDurationDays === undefined || body.warrantyDurationDays === null
    ? null : days(body.warrantyDurationDays);
  return { items, total: cents / 100, validUntil, warrantyDurationDays,
    scope: requireText(body.scope, 'Repair scope'), warrantyTerms: requireText(body.warrantyTerms, 'Warranty terms') };
}

function issueQuotation(record, body, actor, now = new Date()) {
  keys(body, ['expectedVersion', 'items', 'scope', 'warrantyTerms', 'warrantyDurationDays', 'validUntil'], 'quotation');
  checkVersion(record, body.expectedVersion);
  if (!canQuote(record)) fail('Quotation changes are unavailable for this case status.', 409);
  const received = new Date(record.intake?.receivedAt);
  if (!record.intake?.receivedAt || !Number.isFinite(received.getTime()) || received > now) fail('Confirm actual physical receipt before issuing a quotation.');
  requireText(record.intake.physicalCondition, 'Physical condition');
  requireText(record.diagnosis?.findings, 'Diagnostic findings');
  if (record.aiSuggestions?.some(item => !item.reviewed || !['Accepted', 'Rejected'].includes(item.decision))) fail('Review all saved Gemini observations before issuing a quotation.');
  const input = quotationInput(body, now);
  validateCoveredQuotation(record, input);
  const current = latestQuote(record);
  if (current && (!Number.isInteger(current.version) || current.version < 1)) fail('The existing quotation version is invalid. Ask the manager to inspect this record.', 409);
  if (current?.status === 'Pending') current.status = 'Superseded';
  if (current) current.supersededAt = now;
  if (!record.quotations) record.quotations = [];
  record.quotations.push({ ...input, version: (current?.version || 0) + 1, status: 'Pending', createdAt: now,
    issuedBy: actor._id, basedOnCaseVersion: body.expectedVersion, basedOnAssessmentAt: record.diagnosis.assessedAt });
  record.diagnosis.recommendedWork = input.scope;
  for (const [type, field] of [['Part', 'estimatedParts'], ['Labour', 'estimatedLabour']]) {
    record.diagnosis[field] = input.items.filter(item => item.type === type).reduce((sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity, 0) / 100;
  }
  record.status = 'Awaiting approval';
}

function respondQuotation(record, version, body, actor, now = new Date()) {
  keys(body, ['expectedVersion', 'decision', 'reason', 'customerConfirmed'], 'quotation decision');
  checkVersion(record, body.expectedVersion);
  const current = latestQuote(record);
  if (!/^[1-9]\d*$/.test(String(version))) fail('Provide a valid quotation version.');
  if (!current || current.version !== Number(version)) fail('Only the latest quotation can receive a decision.', 409);
  if (record.status !== 'Awaiting approval' || current.status !== 'Pending') fail('This quotation is no longer awaiting a decision.', 409);
  if (!['Accepted', 'Rejected'].includes(body.decision)) fail('Choose Accepted or Rejected.');
  const staff = ['Manager', 'Admin'].includes(actor.role);
  if (actor.role === 'Customer') {
    if (String(record.customerUser) !== String(actor._id)) fail('Repair case not found.', 404);
  } else if (!staff || record.customerUser) {
    fail('The linked customer must record their own quotation decision.', 403);
  } else if (body.customerConfirmed !== true) {
    fail('Confirm that the walk-in customer communicated this decision.');
  }
  const reason = requireText(body.reason, 'Decision note', 2000, staff);
  if (body.decision === 'Accepted' && (!current.validUntil || !Number.isFinite(new Date(current.validUntil).getTime()) || new Date(current.validUntil) <= now)) fail('This quotation has expired. Request a revised quotation.', 409);
  current.status = body.decision;
  current.respondedAt = now;
  current.respondedBy = actor._id;
  current.decisionSource = staff ? 'Recorded customer confirmation' : 'Customer portal';
  current.decisionNote = reason;
  record.status = body.decision === 'Accepted' ? 'Approved' : 'Quotation rejected';
}

module.exports = { quotationInput, issueQuotation, respondQuotation, latestQuote, canQuote };
