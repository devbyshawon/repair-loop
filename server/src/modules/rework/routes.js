const express = require('express');
const authenticateUser = require('../../middleware/authMiddleware');
const authorizeRoles = require('../../middleware/authorizeRoles');
const Cases = require('./CaseRecord');
const Users = require('../../models/User');
const Parts = require('../../models/Part');
const w = require('./workflow');
const { fields, validId, createInventoryService } = require('./inventory');
function createReworkRouter({ Model = Cases, UserModel = Users, PartModel = Parts, inventory = createInventoryService() } = {}) {
  const router = express.Router();
  const route = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const staff = authorizeRoles('Manager', 'Admin', 'Technician');
  const viewers = authorizeRoles('Customer', 'Manager', 'Admin', 'Technician');
  const get = async (caseId, actor) => {
    const record = await Model.findOne({ _id: validId(caseId), ...w.scope(actor) }).select(fields).lean();
    if (!record) w.fail('Repair case not found.', 404);
    return record;
  };
  const tech = async value => value ? UserModel.findById(validId(String(value))) : null;
  async function save(record, patch, actor) {
    const matching = record.__v === undefined ? { __v: { $exists: false } } : { __v: record.__v };
    const result = await Model.findOneAndUpdate({ _id: record._id, ...w.scope(actor), ...matching },
      { $set: patch, $inc: { __v: 1 } }, { returnDocument: "after", runValidators: true }).select(fields).lean();
    if (!result) w.fail('The case changed or was reassigned. Refresh before saving.', 409);
    return result;
  }
  router.use(authenticateUser);
  router.get('/technicians', staff, route(async (_req, res) => res.json(await UserModel.find({ role: 'Technician', isActive: true }).select('_id fullName').sort({ fullName: 1 }))));
  router.get('/cases', viewers, route(async (req, res) => {
    w.only(req.query, ['page'], 'case list');
    const page = Number(req.query.page || 1), limit = 25;
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) w.fail('Invalid page.');
    const filter = { ...w.scope(req.user), ...(req.user.role === 'Customer' ? { rework: { $exists: true } } : {
      $or: [{ rework: { $exists: true } }, { 'execution.checks.result': 'Fail' }, { 'execution.checkHistory.checks.result': 'Fail' }],
    }) };
    const [records, total] = await Promise.all([Model.find(filter).select(fields).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), Model.countDocuments(filter)]);
    res.json({ cases: records.map(record => w.caseJson(record, req.user)), page, total, limit });
  }));
  router.get('/cases/:id', viewers, route(async (req, res) => res.json(w.caseJson(await get(req.params.id, req.user), req.user))));
  router.post('/cases/:id/open', staff, route(async (req, res) => {
    const record = await get(req.params.id, req.user);
    res.json(w.caseJson(await save(record, w.openPatch(record, req.body, req.user, await tech(req.body.technicianId)), req.user), req.user));
  }));
  router.patch('/cases/:id/plan', staff, route(async (req, res) => {
    const record = await get(req.params.id, req.user);
    w.only(req.body, ['expectedVersion', 'technicianId', 'tasks', 'requiredParts', 'notes'], 'corrective plan');
    if (!Array.isArray(req.body.requiredParts) || req.body.requiredParts.length > 50) w.fail('Provide up to 50 required parts.');
    const ids = req.body.requiredParts.map(row => validId(row?.partId));
    const parts = await PartModel.find({ _id: { $in: ids } }).select('_id name partCode compatibleModels availableQuantity').lean();
    const patch = w.planPatch(record, req.body, req.user, await tech(req.body.technicianId), parts);
    res.json(w.caseJson(await save(record, patch, req.user), req.user));
  }));
  for (const [path, prepare, method] of [
    ['submit', w.submitPatch, 'post'], ['inspection', w.inspectionPatch, 'post'], ['outcome', w.closePatch, 'patch'],
  ]) router[method](`/cases/:id/${path}`, staff, route(async (req, res) => {
    const record = await get(req.params.id, req.user);
    res.json(w.caseJson(await save(record, prepare(record, req.body, req.user, await tech(record.assignedTechnician)), req.user), req.user));
  }));
  router.patch('/cases/:id/requote', authorizeRoles('Manager', 'Admin'), route(async (req, res) => {
    const record = await get(req.params.id, req.user);
    res.json(w.caseJson(await save(record, w.requotePatch(record, req.body, req.user), req.user), req.user));
  }));
  router.get('/cases/:id/parts', staff, route(async (req, res) => res.json(await inventory.list(req.params.id, req.user, req.query))));
  router.post('/cases/:id/parts/consume', staff, route(async (req, res) => res.json(w.caseJson(await inventory.consume(req.params.id, req.body, req.user), req.user))));
  router.use((error, _req, res, _next) => {
    const status = error.status || error.statusCode;
    if (status >= 400 && status <= 599) return res.status(status).json({ message: error.message });
    res.status(500).json({ message: 'Could not load or save rework. Refresh and try again.' });
  });
  return router;
}
module.exports = createReworkRouter;
