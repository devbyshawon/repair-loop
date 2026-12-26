const mongoose = require('mongoose');
const Cases = require('./CaseRecord');
const Users = require('../../models/User');
const Parts = require('../../models/Part');
const Movements = require('../../models/StockMovement');
const { applyStockMovement } = require('../../services/stockService');
const w = require('./workflow');
const fields = 'caseNumber customerUser assignedTechnician customer.name device intake.receivedAt diagnosis quotations status execution rework __v updatedAt';
function validId(value) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) w.fail('Invalid case, technician or part identifier.');
  return value.toLowerCase();
}
function input(body) {
  w.only(body, ['expectedVersion', 'requirementId', 'quantity', 'operationId', 'quotationVersion', 'quotationItemIndex', 'withinApprovedScope', 'scopeNote'], 'rework consumption');
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) w.fail('Provide the current expectedVersion.');
  if (!Number.isSafeInteger(body.quantity) || body.quantity < 1 || body.quantity > 1000) w.fail('Use a whole quantity from 1 to 1000.');
  if (typeof body.operationId !== 'string' || !/^[a-zA-Z\d-]{8,80}$/.test(body.operationId)) w.fail('Provide a stable operationId for safe retries.');
  if (typeof body.requirementId !== 'string' || !body.requirementId || body.requirementId.length > 80) w.fail('Select a saved part requirement.');
  if (!Number.isSafeInteger(body.quotationVersion) || body.quotationVersion < 1 || !Number.isInteger(body.quotationItemIndex) || body.quotationItemIndex < 0 || body.quotationItemIndex >= 50) w.fail('Select an approved Part quotation line.');
  if (body.withinApprovedScope !== true) w.fail('Confirm the part is within the approved scope. Additional scope requires a revised quotation through Feature 1.');
  return { ...body, scopeNote: w.text(body.scopeNote, 'How the part matches approved work', 1000, true) };
}
function replay(record, request) {
  const saved = (record.execution?.partsUsed || []).find(row => row.operationId === request.operationId);
  if (!saved) return false;
  if (saved.reworkId !== record.rework?.id || saved.requirementId !== request.requirementId || saved.quantity !== request.quantity
    || saved.quotationVersion !== request.quotationVersion || saved.quotationItemIndex !== request.quotationItemIndex || saved.scopeNote !== request.scopeNote) w.fail('This operationId was already used for different consumption.', 409);
  return true;
}
// Same quotation budget as F5: a revised version does not reset earlier issues.
function approvedLine(record, request, partId) {
  const quote = w.latest(record);
  if (quote.version !== request.quotationVersion) w.fail('The approved quotation changed. Refresh first.', 409);
  const line = quote.items?.[request.quotationItemIndex];
  if (!line || line.type !== 'Part' || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || !line.description?.trim()) w.fail('Select a valid Part line, not Labour.', 409);
  if (quote.items.filter(row => row.type === 'Part' && w.normal(row.description) === w.normal(line.description)).length !== 1) w.fail('Approved Part descriptions must be unique. Request a revised quotation.', 409);
  const previous = record.execution?.partsUsed || [];
  if (previous.some(row => !Number.isInteger(row.quotationItemIndex) || !row.approvedDescription)) w.fail('Previous stock issues need quotation-line review before further consumption.', 409);
  const used = previous.filter(row => row.quotationVersion === quote.version ? row.quotationItemIndex === request.quotationItemIndex
    : String(row.partId) === partId || w.normal(row.approvedDescription) === w.normal(line.description)).reduce((sum, row) => sum + row.quantity, 0);
  if (!Number.isSafeInteger(used) || used + request.quantity > line.quantity) w.fail('This exceeds the remaining approved part quantity. Obtain a revised quotation through Feature 1.', 409);
  return line;
}
function prepareIssue(record, request, actor, tech, part, now = new Date()) {
  w.checkVersion(record, request.expectedVersion); w.workAllowed(record, actor, tech);
  if (record.rework.state !== 'Open') w.fail('Parts may be issued only while corrective work is open. Save further corrective actions before changing a verified repair.', 409);
  const requirement = record.rework.requiredParts.find(row => row.id === request.requirementId);
  if (!requirement || requirement.cancelled) w.fail('Select an active saved part requirement.', 409);
  if (!part || String(part._id) !== requirement.partId) w.fail('Required stock part not found.', 404);
  if (!w.compatible(part, record.device)) w.fail('The part is no longer compatible with the device.', 409);
  if (!Number.isSafeInteger(part.availableQuantity) || part.availableQuantity < request.quantity) w.fail('Insufficient stock.', 409);
  if (!Number.isFinite(part.unitCost) || part.unitCost < 0) w.fail('The part has an invalid recorded unit cost.', 409);
  if (w.consumed(record, requirement.id) + request.quantity > requirement.quantity) w.fail('Quantity exceeds the saved rework requirement.', 409);
  const line = approvedLine(record, request, requirement.partId);
  if ((record.execution.partsUsed || []).length >= 1000) w.fail('Parts history is full.', 409);
  const rework = structuredClone(record.rework);
  rework.revision += 1;
  w.audit(rework, actor, 'Rework part consumed', now, { operationId: request.operationId, requirementId: requirement.id, quantity: request.quantity, quotationVersion: request.quotationVersion });
  const execution = w.pendingExecution(record, actor, 'Rework parts consumption changed the device', now);
  execution.partsUsed = [...(execution.partsUsed || []), { partId: requirement.partId, stockCode: part.partCode, partName: part.name,
    quantity: request.quantity, unitCost: part.unitCost, consumedAt: now, consumedBy: String(actor._id), actorName: actor.fullName,
    quotationVersion: request.quotationVersion, quotationItemIndex: request.quotationItemIndex, approvedDescription: line.description,
    withinApprovedScope: true, scopeNote: request.scopeNote, compatible: true, compatibleModel: record.device.model,
    operationId: request.operationId, reworkId: rework.id, requirementId: requirement.id }];
  return w.finishPatch(record, rework, execution, 'In repair', actor, 'Rework stock consumption', now);
}
function createInventoryService({ Model = Cases, UserModel = Users, PartModel = Parts,
  startSession = () => mongoose.startSession(), applyMovement = applyStockMovement,
  ensureIndexes = () => Promise.all([Parts.init(), Movements.init()]) } = {}) {
  const get = async (caseId, actor, session) => {
    let query = Model.findOne({ _id: validId(caseId), ...w.scope(actor) }).select(fields);
    if (session) query = query.session(session);
    const record = await query.lean();
    if (!record) w.fail('Repair case not found.', 404);
    return record;
  };
  async function list(caseId, actor, query = {}) {
    w.authorise(await get(caseId, actor), actor);
    w.only(query, ['search', 'page'], 'inventory search');
    const search = w.text(query.search, 'Part search', 100);
    const page = Number(query.page || 1), limit = 25;
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) w.fail('Invalid inventory page.');
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = search ? { $or: ['name', 'partCode', 'compatibleModels'].map(key => ({ [key]: { $regex: escaped, $options: 'i' } })) } : {};
    const record = await get(caseId, actor);
    const [parts, total] = await Promise.all([PartModel.find(filter).select('partCode name compatibleModels availableQuantity unitCost').sort({ partCode: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), PartModel.countDocuments(filter)]);
    return { parts: parts.map(part => ({ ...part, _id: String(part._id), compatible: w.compatible(part, record.device) })), page, total, limit };
  }
  async function consume(caseId, body, actor) {
    if (!['Technician', 'Manager', 'Admin'].includes(actor.role)) w.fail('Only repair staff may issue parts.', 403);
    const request = input(body);
    validId(caseId); await ensureIndexes();
    const session = await startSession();
    let result;
    try {
      await session.withTransaction(async () => {
        const record = await get(caseId, actor, session);
        if (replay(record, request)) { result = record; return; }
        const requirement = record.rework?.requiredParts.find(row => row.id === request.requirementId);
        const tech = record.assignedTechnician ? await UserModel.findById(record.assignedTechnician).session(session) : null;
        const part = requirement ? await PartModel.findById(requirement.partId).session(session).lean() : null;
        const patch = prepareIssue(record, request, actor, tech, part);
        const { movement } = await applyMovement({ partId: requirement.partId, type: 'REPAIR_ISSUE', quantity: request.quantity,
          reason: `Rework ${record.caseNumber}: ${request.scopeNote}`.slice(0, 1000), recordedBy: actor._id,
          reference: String(record._id), operationKey: `f9:${caseId}:${request.operationId}` }, session);
        patch.execution.partsUsed.at(-1).movementId = String(movement._id);
        const matching = record.__v === undefined ? { __v: { $exists: false } } : { __v: record.__v };
        result = await Model.findOneAndUpdate({ _id: record._id, ...w.scope(actor), ...matching },
          { $set: patch, $inc: { __v: 1 } }, { returnDocument: "after", runValidators: true, session }).select(fields).lean();
        if (!result) w.fail('The case changed. No stock was consumed; refresh before retrying.', 409);
      });
      return result;
    } catch (error) {
      if (error.code === 11000) {
        const record = await get(caseId, actor);
        if (replay(record, request)) return record;
        w.fail('The operation already exists. Check the parts history before retrying.', 409);
      }
      if (error.code === 20 || /Transaction numbers are only allowed/.test(error.message || '')) w.fail('Stock issues require MongoDB Atlas or a transaction-capable replica set. No stock was consumed.', 503);
      throw error;
    } finally { await session.endSession(); }
  }
  return { list, consume };
}
module.exports = { fields, validId, input, replay, approvedLine, prepareIssue, createInventoryService };
