const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const { randomUUID } = require('node:crypto');
const authenticateUser = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');
const User = require('../models/User');
const RepairCase = require('../models/RepairCase');
const { fail, object, keys, editable, assessmentPatch } = require('../utils/intakeValidation');
const { issueQuotation, respondQuotation } = require('../utils/intakeQuotation');
const { analysePhoto, parseSuggestions, requireAnalysisEdit, reviewSuggestions } = require('../services/geminiService');
const { caseScope, caseJson } = require('../utils/intakeAccess');
const { intakeFields, intakePhotos, MAX_PHOTOS, MAX_PHOTO_BYTES } = require('../utils/intakeMedia');

function createIntakeRouter(Model = RepairCase, Users = User, { analyse = analysePhoto } = {}) {
  const router = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: {
    files: MAX_PHOTOS, fileSize: MAX_PHOTO_BYTES, fields: 1,
    fieldSize: 64 * 1024, parts: MAX_PHOTOS + 1,
  } });
  const route = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
  const validId = id => { if (!mongoose.isObjectIdOrHexString(id)) fail('Invalid repair case or user/photo ID.'); };
  const getCase = async (id, user) => {
    validId(id);
    const record = await Model.findOne({ ...caseScope(user), _id: id });
    if (!record) fail('Repair case not found.', 404);
    return record;
  };
  const targetUser = async (id, role) => {
    validId(id);
    const user = await Users.findById(id);
    if (!user || user.isActive === false || user.role !== role) fail(`Choose an active ${role} account.`);
    return user;
  };
  const contact = user => ({ name: user.fullName, email: user.email || '', phone: user.phone || '' });
  const analysisUpload = multer({ storage: multer.memoryStorage(), limits: {
    fileSize: MAX_PHOTO_BYTES, files: 1, fields: 3, parts: 4, fieldSize: 64000,
  } });

  // Reuse central JWT authentication and live-user role checks for every endpoint.
  router.use(authenticateUser);
  router.get('/technicians', authorizeRoles('Manager', 'Admin'), route(async (_req, res) => {
    res.json(await Users.find({ role: 'Technician', isActive: true }).select('_id fullName').sort({ fullName: 1 }));
  }));
  router.get('/', authorizeRoles('Customer', 'Manager', 'Technician', 'Admin'), route(async (req, res) => {
    const records = await Model.find(caseScope(req.user)).sort({ updatedAt: -1 });
    res.json(records.map(record => caseJson(record, req.user)));
  }));
  router.get('/:id', authorizeRoles('Customer', 'Manager', 'Technician', 'Admin'), route(async (req, res) => {
    res.json(caseJson(await getCase(req.params.id, req.user), req.user));
  }));
  router.post('/', authorizeRoles('Customer', 'Manager', 'Admin'), upload.array('photos', MAX_PHOTOS), route(async (req, res) => {
    let body = req.body;
    if (req.is('multipart/form-data')) {
      try { body = JSON.parse(req.body.case); }
      catch { fail('Provide valid repair case JSON in the case field.'); }
    }
    object(body, 'Repair request');
    if (['role', 'staffRole', 'assignedTechnician', 'createdBy'].some(key => key in body)) fail('Account role and assignment cannot be set when submitting a case.');
    let customerUser;
    if (req.user.role === 'Customer') {
      if (body.customerUser && String(body.customerUser) !== String(req.user._id)) fail('You can submit only your own repair request.', 403);
      customerUser = req.user._id;
      body = { ...body, customer: contact(req.user) };
    } else if (body.customerUser) {
      const customer = await targetUser(body.customerUser, 'Customer');
      customerUser = customer._id;
      body = { ...body, customer: contact(customer) };
    }
    const fields = intakeFields(body);
    const photos = intakePhotos(req.files || []);
    const record = await Model.create({ ...fields, customerUser, conditionPhotos: photos });
    res.status(201).json(caseJson(record, req.user));
  }));
  router.patch('/:id', authorizeRoles('Manager', 'Technician', 'Admin'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    Object.assign(record, assessmentPatch(record, req.body));
    await record.save();
    res.json(caseJson(record, req.user));
  }));
  router.patch('/:id/assignment', authorizeRoles('Manager', 'Admin'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    if (!editable(record)) fail('This case has advanced beyond intake and assessment.', 409);
    object(req.body, 'Assignment');
    if (Object.keys(req.body).some(key => !['assignedTechnician', 'expectedVersion'].includes(key))) fail('Unsupported assignment field.');
    if (!Number.isInteger(req.body.expectedVersion) || req.body.expectedVersion !== record.__v) fail('The case changed. Reopen it before saving.', 409);
    if (!Object.hasOwn(req.body, 'assignedTechnician')) fail('Choose a technician or null to unassign.');
    record.assignedTechnician = req.body.assignedTechnician === null ? undefined : (await targetUser(req.body.assignedTechnician, 'Technician'))._id;
    await record.save();
    res.json(caseJson(record, req.user));
  }));
  router.get('/:id/photos/:photoId', authorizeRoles('Customer', 'Manager', 'Technician', 'Admin'), route(async (req, res) => {
    validId(req.params.id); validId(req.params.photoId);
    const record = await Model.findOne({ ...caseScope(req.user), _id: req.params.id, 'conditionPhotos._id': req.params.photoId })
      .select('+conditionPhotos.data');
    const photo = record?.conditionPhotos.id(req.params.photoId);
    if (!photo?.data) fail('Condition photo not found.', 404);
    res.set({ 'Content-Type': photo.mimeType, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    res.send(Buffer.from(photo.data));
  }));
  router.post('/:id/analyse-image', authorizeRoles('Manager', 'Technician', 'Admin'), analysisUpload.single('image'), route(async (req, res) => {
    keys(req.body, ['photoId', 'expectedVersion', 'replaceExisting'], 'analysis');
    const expectedVersion = req.is('multipart/form-data') && /^\d+$/.test(req.body.expectedVersion || '') ? Number(req.body.expectedVersion) : req.body.expectedVersion;
    const record = await getCase(req.params.id, req.user);
    requireAnalysisEdit(record, expectedVersion);
    if ((record.aiAnalysedAt || record.aiSuggestions?.length) && ![true, 'true'].includes(req.body.replaceExisting)) fail('Confirm replacement before running a new analysis.', 409);
    if (req.file && req.body.photoId) fail('Choose either a saved photo or one uploaded image.');
    let image, photoId = '';
    if (req.file) image = intakePhotos([req.file])[0];
    else if (req.body.photoId) {
      validId(req.body.photoId);
      const source = await Model.findOne({ ...caseScope(req.user), _id: req.params.id, 'conditionPhotos._id': req.body.photoId }).select('+conditionPhotos.data');
      image = source?.conditionPhotos.id(req.body.photoId);
      if (!image?.data) fail('Condition photo not found.', 404);
      photoId = String(image._id);
    } else fail('Choose a saved condition photo or upload an image first.');
    const result = await analyse({ mimeType: image.mimeType, data: Buffer.from(image.data) });
    const suggestions = parseSuggestions(result);
    // Recheck scope/version after the provider call: concurrent assignment/save wins.
    const fresh = await getCase(req.params.id, req.user);
    requireAnalysisEdit(fresh, expectedVersion);
    fresh.aiSuggestions = suggestions;
    fresh.aiPhotoId = photoId;
    fresh.aiAnalysisId = randomUUID();
    fresh.aiAnalysedAt = new Date();
    fresh.aiAnalysedBy = req.user._id;
    fresh.aiModel = result.model;
    await fresh.save();
    res.json(caseJson(fresh, req.user));
  }));
  router.patch('/:id/ai-suggestions', authorizeRoles('Manager', 'Technician', 'Admin'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    reviewSuggestions(record, req.body, req.user);
    await record.save();
    res.json(caseJson(record, req.user));
  }));
  router.post('/:id/quotation', authorizeRoles('Manager', 'Admin'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    issueQuotation(record, req.body, req.user);
    await record.save();
    res.json(caseJson(record, req.user));
  }));
  router.post('/:id/quotation/:version/respond', authorizeRoles('Customer', 'Manager', 'Admin'), route(async (req, res) => {
    const record = await getCase(req.params.id, req.user);
    respondQuotation(record, req.params.version, req.body, req.user);
    await record.save();
    res.json(caseJson(record, req.user));
  }));
  router.use((error, _req, res, next) => {
    if (error instanceof multer.MulterError) return res.status(400).json({ message: 'Use the case JSON field and at most five photos, each 5 MB or smaller.' });
    if (error.name === 'VersionError') return res.status(409).json({ message: 'The case changed. Reopen it before saving.' });
    if (error.code === 11000) return res.status(409).json({ message: 'The case number already exists. Please try again.' });
    if (Number.isInteger(error.status) && error.status >= 400 && error.status <= 599) return res.status(error.status).json({ message: error.message });
    next(error);
  });
  return router;
}

module.exports = { createIntakeRouter };
