const mongoose = require('mongoose');
const Cases = require('./CaseRecord');
const User = require('../../models/User');
const Part = require('../../models/Part');
const StockMovement = require('../../models/StockMovement');
const { applyStockMovement } = require('../../services/stockService');
const { scope, only, fail, text, checkVersion, latest, requireEditable, requireTechnician, invalidateChecks, appendAudit } = require('./workflow');

const normal = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
function compatibleWith(part, device) {
  if (!normal(device?.model)) return false;
  const targets = new Set([normal(device.model), normal(`${device.brand || ''} ${device.model}`)]);
  return (part.compatibleModels || []).some(model => targets.has(normal(model)));
}
function requestInput(body) {
  only(body, ['expectedVersion', 'partId', 'quantity', 'operationId', 'quotationVersion', 'quotationItemIndex', 'withinApprovedScope', 'scopeNote'], 'parts request');
  if (!mongoose.isObjectIdOrHexString(body.partId)) fail('Choose a valid inventory Part ID.');
  if (!Number.isSafeInteger(body.quantity) || body.quantity < 1 || body.quantity > 1000) fail('Consumption quantity must be a whole number from 1 to 1000.');
  if (typeof body.operationId !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(body.operationId)) fail('Provide a valid consumption operationId.');
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) fail('Provide the current case expectedVersion.');
  if (!Number.isSafeInteger(body.quotationVersion) || body.quotationVersion < 1 || !Number.isInteger(body.quotationItemIndex) || body.quotationItemIndex < 0 || body.quotationItemIndex >= 50) fail('Choose a Part line in the latest accepted quotation.');
  if (body.withinApprovedScope !== true) fail('Confirm this stock part is within the approved scope. Extra work requires a revised quotation through Feature 1.');
  return { ...body, partId: new mongoose.Types.ObjectId(body.partId).toHexString(), scopeNote: text(body.scopeNote, 'Part-to-quotation scope explanation', 1000, true) };
}
function existingOperation(record, input) {
  const saved = (record.execution?.partsUsed || []).find(item => item.operationId === input.operationId);
  if (!saved) return false;
  if (String(saved.partId) !== input.partId || saved.quantity !== input.quantity || saved.quotationVersion !== input.quotationVersion || saved.quotationItemIndex !== input.quotationItemIndex || saved.scopeNote !== input.scopeNote) fail('This operationId already records a different consumption. Refresh the case.', 409);
  return true;
}
function approvedLine(record, input) {
  const quote = latest(record);
  if (quote.version !== input.quotationVersion) fail('The approved quotation changed. Refresh before recording parts.', 409);
  const line = quote.items?.[input.quotationItemIndex];
  if (!line || line.type !== 'Part' || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || typeof line.description !== 'string' || !line.description.trim()) fail('Select an approved Part line, not a Labour line.', 409);
  const previous = record.execution?.partsUsed || [];
  if (quote.items.filter(item => item.type === 'Part' && normal(item.description) === normal(line.description)).length !== 1) fail('Use unique Part-line descriptions in the revised quotation before issuing stock.', 409);
  if (previous.some(item => !Number.isInteger(item.quotationItemIndex) || !item.approvedDescription)) fail('Earlier consumption has no quotation-line mapping. Ask the manager to review it before issuing more parts.', 409);
  const used = previous.filter(item => item.quotationVersion === quote.version
    ? item.quotationItemIndex === input.quotationItemIndex
    : String(item.partId) === input.partId || normal(item.approvedDescription) === normal(line.description)).reduce((total, item) => total + item.quantity, 0);
  if (!Number.isSafeInteger(used) || used + input.quantity > line.quantity) fail('This quantity exceeds the remaining approved quotation line. Request a revised quotation first.', 409);
  return line;
}
const selectCase = 'caseNumber customerUser assignedTechnician customer.name device intake diagnosis.findings diagnosis.recommendedWork diagnosis.unrepairable quotations status execution __v updatedAt';
const validId = value => { if (!mongoose.isObjectIdOrHexString(value)) fail('Invalid repair case identifier.'); return value; };

function createPartsService({ Model = Cases, Users = User, Parts = Part, Movements = StockMovement,
  startSession = () => mongoose.startSession(), applyMovement = applyStockMovement,
  ensureIndexes = () => Promise.all([Part.init(), StockMovement.init()]) } = {}) {
  async function getCase(caseId, actor, session) {
    let query = Model.findOne({ _id: validId(caseId), ...scope(actor) }).select(selectCase);
    if (session) query = query.session(session);
    const record = await query.lean();
    if (!record) fail('Repair case not found.', 404);
    return record;
  }
  async function list(caseId, actor, query = {}) {
    const record = await getCase(caseId, actor);
    if (!['Technician', 'Manager', 'Admin'].includes(actor.role)) fail('This role cannot view inventory for repair work.', 403);
    only(query, ['search', 'page', 'limit'], 'parts query');
    const search = text(query.search, 'Search', 100);
    const page = Number(query.page || 1), limit = Number(query.limit || 25);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 50) fail('Use a valid page and limit (1–50).');
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = search ? { $or: ['name', 'partCode', 'compatibleModels'].map(key => ({ [key]: { $regex: escaped, $options: 'i' } })) } : {};
    const [parts, total] = await Promise.all([
      Parts.find(filter).select('partCode name compatibleModels unitCost availableQuantity').sort({ partCode: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), Parts.countDocuments(filter),
    ]);
    return { parts: parts.map(part => ({ _id: String(part._id), partCode: part.partCode, name: part.name,
      compatibleModels: part.compatibleModels, unitCost: part.unitCost, availableQuantity: part.availableQuantity,
      compatible: compatibleWith(part, record.device) })), total, page, limit };
  }
  async function consume(caseId, body, actor) {
    if (!['Technician', 'Manager', 'Admin'].includes(actor.role)) fail('Only authorised repair staff can record parts.', 403);
    const input = requestInput(body);
    validId(caseId);
    // Shared movement uniqueness must exist before the first transactional issue.
    await ensureIndexes();
    const session = await startSession();
    let result;
    try {
      await session.withTransaction(async () => {
        const record = await getCase(caseId, actor, session);
        // Check ownership/assignment first. A byte-equivalent retry remains safe
        // even if the case has advanced since the first committed operation.
        if (existingOperation(record, input)) { result = record; return; }
        checkVersion(record, input.expectedVersion); requireEditable(record);
        const technician = record.assignedTechnician ? await Users.findById(record.assignedTechnician).session(session) : null;
        requireTechnician(record, actor, technician);
        const line = approvedLine(record, input);
        const part = await Parts.findById(input.partId).session(session).lean();
        if (!part) fail('Stock part not found in the shared inventory.', 404);
        if (!compatibleWith(part, record.device)) fail('This part is not recorded as compatible with the device model.', 409);
        if (!Number.isSafeInteger(part.availableQuantity) || part.availableQuantity < input.quantity) fail('Insufficient stock. Refresh the available quantity.', 409);
        if (!Number.isFinite(part.unitCost) || part.unitCost < 0) fail('The inventory part has an invalid recorded unit cost.', 409);
        const now = new Date();
        const previous = record.execution || {};
        if ((previous.partsUsed || []).length >= 1000) fail('This case has reached its parts history limit.', 409);
        const execution = invalidateChecks({ ...previous, stage: 'In repair', outcome: 'Pending', technician: technician.fullName,
          partsUsed: [...(previous.partsUsed || []), { partId: String(part._id), stockCode: part.partCode, partName: part.name,
            quantity: input.quantity, unitCost: part.unitCost, compatible: true, compatibleModel: record.device.model,
            consumedAt: now, quotationVersion: input.quotationVersion, quotationItemIndex: input.quotationItemIndex,
            approvedDescription: line.description, withinApprovedScope: true, scopeNote: input.scopeNote,
            operationId: input.operationId, consumedBy: String(actor._id), actorName: actor.fullName }] }, record, actor, 'Parts consumption changed the repaired device', now);
        appendAudit(execution, record, actor, 'Parts consumption', now);
        execution.workLog.at(-1).operationId = input.operationId;
        const { movement } = await applyMovement({ partId: input.partId, type: 'REPAIR_ISSUE', quantity: input.quantity,
          reason: `Repair ${record.caseNumber || caseId}: ${input.scopeNote}`.slice(0, 1000), recordedBy: actor._id,
          reference: String(record._id), operationKey: `f5:${caseId}:${input.operationId}` }, session);
        execution.partsUsed.at(-1).movementId = String(movement._id);
        const matchingVersion = record.__v === undefined ? { __v: { $exists: false } } : { __v: record.__v };
        result = await Model.findOneAndUpdate({ _id: record._id, ...scope(actor), ...matchingVersion },
          { $set: { execution, status: 'In repair' }, $inc: { __v: 1 } }, { returnDocument: "after", runValidators: true, session }).select(selectCase).lean();
        if (!result) fail('The case changed or was reassigned. No stock was consumed; refresh before retrying.', 409);
      });
      return result;
    } catch (error) {
      if (error.code === 11000) {
        const saved = await getCase(caseId, actor);
        if (existingOperation(saved, input)) return saved;
        fail('This stock operation already exists. Refresh and check the parts history.', 409);
      }
      if (error.code === 20 || error.codeName === 'IllegalOperation' || /Transaction numbers are only allowed/.test(error.message || '')) fail('Parts consumption requires MongoDB Atlas or a transaction-capable replica set. No stock was consumed.', 503);
      throw error;
    } finally { await session.endSession(); }
  }
  return { list, consume };
}
module.exports = { createPartsService, compatibleWith, requestInput, existingOperation, approvedLine };
