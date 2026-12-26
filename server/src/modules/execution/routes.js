const express = require('express');
const mongoose = require('mongoose');
const authenticateUser = require('../../middleware/authMiddleware');
const authorizeRoles = require('../../middleware/authorizeRoles');
const User = require('../../models/User');
const CaseRecord = require('./CaseRecord');
const { createPartsService } = require('./parts');
const { scope, version, caseJson, workPatch, assignmentPatch, qualityPatch, outcomePatch, requotePatch, only, fail } = require('./workflow');

function createExecutionRouter(Model = CaseRecord, Users = User, { partsService = createPartsService() } = {}) {
  const router = express.Router();
  const fields = "caseNumber customerUser assignedTechnician customer.name device.category device.brand device.model device.reportedFaults intake.receivedAt diagnosis.findings diagnosis.recommendedWork diagnosis.unrepairable quotations status execution __v updatedAt";
  const route = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const id = value => { if (!mongoose.isObjectIdOrHexString(value)) fail('Invalid repair case or technician identifier.'); return value; };
  const getCase = async (caseId, user) => {
    const record = await Model.findOne({ _id: id(caseId), ...scope(user) }).select(fields).lean();
    if (!record) fail('Repair case not found.', 404);
    return record;
  };
  async function save(record, patch, user) {
    if (!patch) return record;
    // All writers, including F1, share the document __v. A changed assignment,
    // quotation or case snapshot must never be overwritten with an older form.
    const matchingVersion = record.__v === undefined ? { __v: { $exists: false } } : { __v: version(record) };
    const updated = await Model.findOneAndUpdate(
      { _id: record._id, ...scope(user), ...matchingVersion },
      { $set: patch, $inc: { __v: 1 } }, { returnDocument: "after", runValidators: true },
    ).select(fields).lean();
    if (!updated) fail('This case changed or was reassigned. Refresh before saving again.', 409);
    return updated;
  }
  router.use(authenticateUser);
  router.get('/technicians', authorizeRoles('Manager', 'Admin'), route(async (_req, res) => {
    res.json(await Users.find({ role: 'Technician', isActive: true }).select('_id fullName').sort({ fullName: 1 }));
  }));
  router.get('/cases', authorizeRoles('Customer', 'Manager', 'Technician', 'Admin'), route(async (req, res) => {
    if (Object.keys(req.query).some(key => !['page', 'limit'].includes(key))) fail('Only page and limit query parameters are supported.');
    const page = Number(req.query.page || 1), limit = Number(req.query.limit || 25);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 50) fail('Use a valid page and limit (1–50).');
    const filter = scope(req.user);
    const [records, total] = await Promise.all([
      Model.find(filter).select(fields).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Model.countDocuments(filter),
    ]);
    res.json({ cases: records.map(record => caseJson(record, req.user)), page, limit, total });
  }));
  router.get('/cases/:id', authorizeRoles('Customer', 'Manager', 'Technician', 'Admin'), route(async (req, res) => {
    res.json(caseJson(await getCase(req.params.id, req.user), req.user));
  }));
  router.patch('/cases/:id/assignment', authorizeRoles('Manager', 'Admin'), route(async (req, res) => {
    only(req.body, ['expectedVersion', 'technicianId'], 'assignment');
    const record = await getCase(req.params.id, req.user);
    const technician = await Users.findById(id(req.body.technicianId));
    const patch = assignmentPatch(record, req.body, req.user, technician);
    res.json(caseJson(await save(record, patch, req.user), req.user));
  }));
  router.patch('/cases/:id/work', authorizeRoles('Manager', 'Admin', 'Technician'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    const technician = record.assignedTechnician ? await Users.findById(record.assignedTechnician) : null;
    const patch = workPatch(record, req.body, req.user, technician);
    res.json(caseJson(await save(record, patch, req.user), req.user));
  }));
  for (const [path, prepare] of [['quality', qualityPatch], ['outcome', outcomePatch]]) {
    router.patch(`/cases/:id/${path}`, authorizeRoles('Manager', 'Admin', 'Technician'), route(async (req, res) => {
      const record = await getCase(req.params.id, req.user);
      const technician = record.assignedTechnician ? await Users.findById(record.assignedTechnician) : null;
      const patch = prepare(record, req.body, req.user, technician);
      res.json(caseJson(await save(record, patch, req.user), req.user));
    }));
  }
  router.patch('/cases/:id/requote', authorizeRoles('Manager', 'Admin'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    res.json(caseJson(await save(record, requotePatch(record, req.body, req.user), req.user), req.user));
  }));
  router.get('/cases/:id/parts', authorizeRoles('Manager', 'Admin', 'Technician'), route(async (req, res) => {
    res.json(await partsService.list(req.params.id, req.user, req.query));
  }));
  router.post('/cases/:id/parts/consume', authorizeRoles('Manager', 'Admin', 'Technician'), route(async (req, res) => {
    res.json(caseJson(await partsService.consume(req.params.id, req.body, req.user), req.user));
  }));
  router.use((error, _req, res, _next) => {
    const status = error.status || error.statusCode;
    if (status && status >= 400 && status <= 599) return res.status(status).json({ message: error.message });
    return res.status(500).json({ message: 'Could not save or load repair execution. Try again later.' });
  });
  return router;
}
module.exports = createExecutionRouter;
