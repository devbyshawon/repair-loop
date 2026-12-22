const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const User = require('../models/User');
const Claim = require('../models/WarrantyClaim');
const Evidence = require('../models/WarrantyEvidence');
const Task = require('../models/TransportTask');
const RepairCase = require('../modules/intake/RepairCase');
const { intakePhotos } = require('../modules/intake/media');
const r = require('./warrantyRules');
const cases = () => mongoose.connection.db.collection('repaircases');
function id(value, label = 'identifier') {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) r.fail(`Invalid ${label}.`);
  return new mongoose.Types.ObjectId(value);
}
async function actorFor(actorId, roles = r.VIEWERS, session) {
  const actor = await User.findById(actorId).session(session || null).lean();
  if (!actor || actor.isActive !== true || !roles.includes(actor.role) || (actor.role === 'Customer' && !actor.isEmailVerified)) r.fail('This account cannot access warranty claims.', 403);
  return actor;
}
async function scoped(actor, session) {
  if (actor.role === 'Customer') return { customer: actor._id };
  if (actor.role === 'Technician') {
    const linked = await cases().distinct('warrantyFollowup.claimId', { assignedTechnician: actor._id }, { session });
    return { _id: { $in: linked } };
  }
  return {};
}
async function findClaim(actor, claimId, session) {
  const record = await Claim.findOne({ $and: [{ _id: id(claimId, 'claim ID') }, await scoped(actor, session)] }).session(session || null);
  if (!record) r.fail('Warranty claim not found.', 404);
  return record;
}
function checkVersion(record, expected) {
  if (record.__v !== r.version(expected)) r.fail('The claim changed. Refresh before saving.', 409);
}
async function transaction(fn) {
  await Promise.all([Claim.init(), Evidence.init(), RepairCase.init()]);
  return mongoose.connection.transaction(fn);
}
async function original(originalId, customer, session) {
  const record = await cases().findOne({ _id: originalId, customerUser: customer }, { session, projection: { conditionPhotos: 0, aiSuggestions: 0 } });
  if (!record) r.fail('Original repair case not found.', 404);
  const task = record.transport?.returnTask ? await Task.findById(record.transport.returnTask).session(session || null).lean() : null;
  return { record, source: r.sourceSnapshot(record, task) };
}
async function lockCase(record, session, changes) {
  const matching = record.__v === undefined ? { $exists: false } : record.__v;
  const result = await cases().updateOne({ _id: record._id, __v: matching }, { $inc: { __v: 1 }, ...(changes ? { $set: changes } : {}) }, { session });
  if (result.matchedCount !== 1) r.fail('The repair case changed. Refresh before trying again.', 409);
}
function evidenceInput(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > 3 || files.some(f => !Buffer.isBuffer(f.buffer) || f.buffer.length > 2 * 1024 * 1024) || files.reduce((n, f) => n + f.buffer.length, 0) > 4 * 1024 * 1024) r.fail('Attach 1 to 3 JPG, PNG or WebP images: at most 2 MB each and 4 MB in total.');
  return intakePhotos(files);
}
async function awaitingEarlierReturn(originalCase, session) {
  const previous = await Claim.findOne({ originalCase, followUpCase: { $ne: null } }).sort({ reviewedAt: -1, _id: -1 }).session(session || null).lean();
  if (!previous) return false;
  const child = await cases().findOne({ _id: previous.followUpCase }, { session, projection: { intake: 1, transport: 1 } });
  if (!child?.intake?.receivedAt) return false;
  const task = child.transport?.returnTask ? await Task.findById(child.transport.returnTask).session(session || null).lean() : null;
  return !task || task.status !== 'Completed' || task.type !== 'RepairReturn' || String(task.sourceId) !== String(child._id) || String(task.customer) !== String(previous.customer) || !child.transport.returnDeliveredAt || new Date(task.completedAt).getTime() !== new Date(child.transport.returnDeliveredAt).getTime();
}
async function createClaim(actorId, body, files) {
  r.only(body, ['originalCase', 'fault', 'followupMethod']);
  const originalId = id(body.originalCase, 'original repair case ID');
  const fault = r.text(body.fault, 'Recurring fault');
  const followupMethod = body.followupMethod ?? 'Walk-in';
  if (!['Walk-in', 'Pickup'].includes(followupMethod)) r.fail('Choose Walk-in or Pickup for the follow-up arrival method.');
  const photos = evidenceInput(files);
  const actor = await actorFor(actorId, ['Customer']);
  const claimId = new mongoose.Types.ObjectId(), at = new Date();
  await transaction(async session => {
    await actorFor(actorId, ['Customer'], session);
    const { record, source } = await original(originalId, actor._id, session);
    if (await awaitingEarlierReturn(originalId, session)) r.fail('The earlier follow-up device must be delivered back before another recurring-fault claim.', 409);
    await lockCase(record, session);
    const claim = new Claim({ _id: claimId, claimNumber: `WC-${at.getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
      customer: actor._id, originalCase: originalId, deliveryTask: source.deliveryTask, source, fault, followupMethod,
      submittedAt: at, evidence: photos.map(p => ({ filename: p.filename, mimeType: p.mimeType, size: p.size })),
      history: [{ action: 'Submitted', actor: actor._id, at, notes: 'Recurring fault submitted with evidence.' }] });
    await claim.save({ session });
    for (let ordinal = 0; ordinal < photos.length; ordinal++) await new Evidence({ claim: claimId, ordinal, data: photos[ordinal].data }).save({ session });
  });
  return getClaim(actorId, String(claimId));
}
async function claimJson(record, actor, session) {
  const claim = record.toObject ? record.toObject() : record;
  const followup = claim.followUpCase ? await cases().findOne({ _id: claim.followUpCase }, { session, projection: { caseNumber: 1, customerUser: 1, assignedTechnician: 1, status: 1, intake: 1, quotations: { $slice: -1 }, execution: 1, warrantyFollowup: 1, __v: 1 } }) : null;
  if (actor.role === 'Technician' && (!followup || String(followup.assignedTechnician) !== String(actor._id))) r.fail('Warranty claim not found.', 404);
  const quote = followup?.quotations?.at(-1);
  return { ...claim, followup: followup ? { _id: followup._id, caseNumber: followup.caseNumber, __v: followup.__v ?? 0,
    status: followup.status, receivedAt: followup.intake?.receivedAt || null, progress: followup.execution?.progress || 0,
    outcome: followup.execution?.outcome || 'Pending', workStarted: (followup.quotations || []).some(q => q.status === 'Accepted') || Boolean(followup.execution?.workLog?.length), outcomeReason: followup.execution?.outcomeReason || '',
    completedAt: followup.execution?.closedAt || null, readyForReturnAt: followup.execution?.readyForReturnAt || null,
    quotation: quote ? { version: quote.version, status: quote.status, total: quote.total, scope: quote.scope } : null } : null,
    permissions: { canReview: r.MANAGERS.includes(actor.role) && claim.status === 'Submitted',
      canWithdraw: actor.role === 'Customer' && claim.status === 'Submitted', canClose: r.MANAGERS.includes(actor.role) && claim.status === 'FollowUp' } };
}
async function getClaim(actorId, claimId) {
  const actor = await actorFor(actorId), record = await findClaim(actor, claimId);
  return claimJson(record, actor);
}
async function listClaims(actorId, query) {
  const actor = await actorFor(actorId), p = r.pagination(query);
  const filter = { ...await scoped(actor), ...(p.status === 'All' ? {} : { status: p.status }) };
  const [records, total] = await Promise.all([Claim.find(filter).sort({ submittedAt: -1, _id: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).lean(), Claim.countDocuments(filter)]);
  const claims = [];
  for (const record of records) {
    try { claims.push(await claimJson(record, actor)); }
    catch (error) { if (error.statusCode !== 404) throw error; }
  }
  return { claims, total, ...p };
}
async function options(actorId, query) {
  const actor = await actorFor(actorId, ['Customer']), p = r.pagination(query);
  if (p.status !== 'All') r.fail('Status filters apply to claim history only.');
  const filter = { customerUser: actor._id, 'transport.returnDeliveredAt': { $exists: true }, warrantyFollowup: { $exists: false } };
  const [records, total] = await Promise.all([cases().find(filter, { projection: { conditionPhotos: 0, aiSuggestions: 0 } }).sort({ 'transport.returnDeliveredAt': -1, _id: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).toArray(), cases().countDocuments(filter)]);
  const result = [];
  for (const record of records) {
    let reason = '', source;
    try {
      const task = record.transport?.returnTask ? await Task.findById(record.transport.returnTask).lean() : null;
      source = r.sourceSnapshot(record, task);
      if (await Claim.exists({ originalCase: record._id, active: true })) reason = 'An active warranty claim already exists for this repair.';
      else if (await awaitingEarlierReturn(record._id)) reason = 'The earlier follow-up device has not been delivered back yet.';
    } catch (error) { if (!error.statusCode) throw error; reason = error.message; }
    result.push({ _id: record._id, caseNumber: record.caseNumber, device: [record.device?.brand, record.device?.model].filter(Boolean).join(' '), eligible: !reason, reason, source });
  }
  return { options: result, total, page: p.page, limit: p.limit };
}
async function reviewClaim(actorId, claimId, body) {
  r.only(body, ['expectedVersion', 'decision', 'reason', 'scopeAssessment', 'agreedDurationDays', 'durationBasis', 'existingTermsConfirmed', 'withinOriginalScope', 'coveredItemIndices', 'coveredScope']);
  r.version(body.expectedVersion);
  await actorFor(actorId, r.MANAGERS);
  await transaction(async session => {
    const actor = await actorFor(actorId, r.MANAGERS, session), claim = await findClaim(actor, claimId, session);
    checkVersion(claim, body.expectedVersion);
    if (claim.status !== 'Submitted') r.fail('This claim has already been reviewed or closed.', 409);
    const owner = await actorFor(claim.customer, ['Customer'], session);
    const { record, source } = await original(claim.originalCase, claim.customer, session);
    if (JSON.stringify(source) !== JSON.stringify(claim.source)) r.fail('The original warranty source changed. Reconcile the source and submit a fresh claim.', 409);
    const assessment = r.assessment(source, claim.submittedAt, body), at = new Date();
    await lockCase(record, session);
    const covered = assessment.decision === 'Covered';
    const child = new RepairCase({ customerUser: claim.customer,
      customer: { name: owner.fullName, email: owner.email, phone: owner.phone || '' },
      device: { ...source.device, reportedFaults: claim.fault, photos: [] },
      intake: { method: claim.followupMethod }, status: 'Submitted', conditionPhotos: [],
      warrantyFollowup: { claimId: claim._id, claimNumber: claim.claimNumber, originalCase: claim.originalCase,
        mode: assessment.decision, coveredScope: assessment.coveredScope, coveredItems: assessment.coveredItems,
        originalDeliveryAt: source.deliveredAt, originalExpiresAt: assessment.expiresAt,
        createdAt: at, createdBy: actor._id },
      diagnosis: { recommendedWork: covered ? assessment.coveredScope : claim.fault } });
    await child.save({ session });
    claim.assessment = assessment; claim.reviewedBy = actor._id; claim.reviewedAt = at;
    claim.followUpCase = child._id; claim.status = 'FollowUp';
    claim.history.push({ action: covered ? 'Covered' : 'Not covered', actor: actor._id, at, notes: assessment.reason });
    claim.history.push({ action: 'Follow-up created', actor: actor._id, at, notes: `${child.caseNumber}: ${covered ? 'covered items waived; quotation acceptance still required' : 'new quotation and acceptance required'}.` });
    await claim.save({ session });
  });
  return getClaim(actorId, claimId);
}
async function withdrawClaim(actorId, claimId, body) {
  r.only(body, ['expectedVersion', 'reason']); r.version(body.expectedVersion);
  const reason = r.text(body.reason, 'Withdrawal reason', 1000);
  await actorFor(actorId, ['Customer']);
  await transaction(async session => {
    const actor = await actorFor(actorId, ['Customer'], session), claim = await findClaim(actor, claimId, session);
    checkVersion(claim, body.expectedVersion);
    if (claim.status !== 'Submitted') r.fail('Only an unreviewed claim can be withdrawn.', 409);
    const at = new Date(); claim.status = 'Withdrawn'; claim.active = false; claim.closedAt = at; claim.closedBy = actor._id;
    claim.finalOutcome = 'Withdrawn'; claim.finalExplanation = reason;
    claim.history.push({ action: 'Withdrawn', actor: actor._id, at, notes: reason });
    await claim.save({ session });
  });
  return getClaim(actorId, claimId);
}
async function closeClaim(actorId, claimId, body) {
  r.only(body, ['expectedVersion', 'expectedFollowUpVersion', 'explanation', 'notProceedingConfirmed']);
  r.version(body.expectedVersion); r.version(body.expectedFollowUpVersion, 'expectedFollowUpVersion');
  const explanation = r.text(body.explanation, 'Final outcome explanation');
  await actorFor(actorId, r.MANAGERS);
  await transaction(async session => {
    const actor = await actorFor(actorId, r.MANAGERS, session), claim = await findClaim(actor, claimId, session);
    checkVersion(claim, body.expectedVersion);
    if (claim.status !== 'FollowUp' || !claim.followUpCase) r.fail('A reviewed, open follow-up is required.', 409);
    const child = await cases().findOne({ _id: claim.followUpCase, customerUser: claim.customer, 'warrantyFollowup.claimId': claim._id }, { session });
    if (!child) r.fail('Linked follow-up repair not found.', 409);
    if ((child.__v ?? 0) !== body.expectedFollowUpVersion) r.fail('The follow-up repair changed. Refresh before recording the final outcome.', 409);
    const at = new Date(), outcome = r.closureOutcome(child, at);
    if (outcome.outcome === 'Repaired') {
      const quote = child.quotations?.at(-1);
      if (!quote || quote.status !== 'Accepted' || quote.supersededAt) r.fail('The follow-up requires its current accepted quotation.', 409);
      r.itemsSnapshot(quote.items, quote.total);
      r.validateCoveredQuotation(child, quote);
    }
    if (outcome.outcome === 'NotProceeding') {
      if (body.notProceedingConfirmed !== true) r.fail('Confirm that the customer is not proceeding with this unstarted follow-up.');
      const invoice = await mongoose.connection.db.collection('invoices').findOne({ repairCase: child._id, status: { $ne: 'Void' } }, { session });
      if (invoice) r.fail('Resolve the linked invoice through invoicing before closing a repair that is not proceeding.', 409);
    }
    await lockCase(child, session, outcome.outcome === 'NotProceeding' ? { status: 'Closed - not proceeding', updatedAt: at } : undefined);
    claim.status = outcome.outcome === 'Repaired' ? 'Resolved' : 'Closed'; claim.active = false;
    claim.finalOutcome = outcome.outcome; claim.finalExplanation = explanation; claim.closedAt = at; claim.closedBy = actor._id;
    claim.resolution = { ...outcome, followUpCase: child._id, caseNumber: child.caseNumber,
      quotationVersion: child.quotations?.at(-1)?.version || null, quotationTotal: child.quotations?.at(-1)?.total ?? null,
      checks: (child.execution?.checks || []).map(({ name, result }) => ({ name, result })),
      workRevision: child.execution?.workRevision ?? null, coveredItems: claim.assessment.coveredItems };
    claim.history.push({ action: 'Final outcome', actor: actor._id, at, notes: `${outcome.outcome}: ${explanation}` });
    await claim.save({ session });
  });
  return getClaim(actorId, claimId);
}
async function evidence(actorId, claimId, ordinal) {
  const actor = await actorFor(actorId), claim = await findClaim(actor, claimId);
  await claimJson(claim, actor);
  if (typeof ordinal !== 'string' || !/^[0-2]$/.test(ordinal)) r.fail('Invalid evidence identifier.');
  const index = Number(ordinal), meta = claim.evidence[index];
  if (!meta) r.fail('Evidence not found.', 404);
  const file = await Evidence.findOne({ claim: claim._id, ordinal: index }).select('+data');
  if (!file?.data) r.fail('Evidence not found.', 404);
  return { data: file.data, mimeType: meta.mimeType };
}
module.exports = { createClaim, getClaim, listClaims, options, reviewClaim, withdrawClaim, closeClaim, evidence, evidenceInput };
