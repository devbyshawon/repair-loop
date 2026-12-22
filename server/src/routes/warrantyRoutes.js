const express = require('express');
const multer = require('multer');
const authenticateUser = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');
const service = require('../services/warrantyService');
const rules = require('../services/warrantyRules');
function createWarrantyRouter() {
  const router = express.Router();
  const run = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const upload = multer({ storage: multer.memoryStorage(), limits: { files: 3, fileSize: 2 * 1024 * 1024, fields: 1, fieldSize: 32000, parts: 4 } });
  router.use(authenticateUser, authorizeRoles(...rules.VIEWERS));
  router.use((req, res, next) => {
    if (req.user.role === 'Customer' && !req.user.isEmailVerified) return res.status(403).json({ message: 'Verify your email before using warranty claims.' });
    next();
  });
  router.get('/options', authorizeRoles('Customer'), run(async (req, res) => res.json(await service.options(req.user._id, req.query))));
  router.get('/', run(async (req, res) => res.json(await service.listClaims(req.user._id, req.query))));
  router.post('/', authorizeRoles('Customer'), upload.array('evidence', 3), run(async (req, res) => {
    let body = req.body;
    if (req.is('multipart/form-data')) {
      rules.only(req.body, ['claim'], 'multipart claim');
      try { body = JSON.parse(req.body.claim); }
      catch (error) { throw Object.assign(new Error('Supply valid JSON in the claim field.', { cause: error }), { statusCode: 400 }); }
    }
    res.status(201).json({ claim: await service.createClaim(req.user._id, body, req.files || []) });
  }));
  router.get('/:claimId/evidence/:ordinal', run(async (req, res) => {
    const file = await service.evidence(req.user._id, req.params.claimId, req.params.ordinal);
    res.set({ 'Content-Type': file.mimeType, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'" });
    res.send(Buffer.from(file.data));
  }));
  router.get('/:claimId', run(async (req, res) => res.json({ claim: await service.getClaim(req.user._id, req.params.claimId) })));
  router.post('/:claimId/review', authorizeRoles('Manager', 'Admin'), run(async (req, res) => res.json({ claim: await service.reviewClaim(req.user._id, req.params.claimId, req.body) })));
  router.post('/:claimId/withdraw', authorizeRoles('Customer'), run(async (req, res) => res.json({ claim: await service.withdrawClaim(req.user._id, req.params.claimId, req.body) })));
  router.post('/:claimId/close', authorizeRoles('Manager', 'Admin'), run(async (req, res) => res.json({ claim: await service.closeClaim(req.user._id, req.params.claimId, req.body) })));
  router.use((error, _req, res, next) => {
    if (error.code === 11000) return res.status(409).json({ message: 'An active claim or linked follow-up already exists. Refresh your history.' });
    if (error.name === 'VersionError') return res.status(409).json({ message: 'This claim changed. Refresh before saving.' });
    if (error.name === 'MulterError') return res.status(400).json({ message: 'Upload up to three evidence images, at most 2 MB each, with one claim field.' });
    const status = error.statusCode || error.status;
    if (status && status >= 400 && status < 600) return res.status(status).json({ message: error.message });
    next(error);
  });
  return router;
}
module.exports = { createWarrantyRouter };
