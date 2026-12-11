const express = require("express");
const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const service = require("../services/costComparisonService");
const router = express.Router();
const handle = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
router.use(authenticateUser, authorizeRoles("Customer"));
router.use((req, res, next) => {
  if (!req.user.isEmailVerified) return res.status(403).json({ success: false, message: "Verify your email before using cost comparisons." });
  next();
});
router.get("/quotations", handle(async (req, res) => {
  res.json({ success: true, quotations: await service.listComparisonQuotations(req.user._id) });
}));
router.post("/preview", handle(async (req, res) => {
  res.json({ success: true, comparison: await service.previewComparison(req.user._id, req.body) });
}));
router.get("/", handle(async (req, res) => {
  res.json({ success: true, ...await service.listComparisons(req.user._id, req.query) });
}));
router.post("/", handle(async (req, res) => {
  res.status(201).json({ success: true, comparison: await service.saveComparison(req.user._id, req.body) });
}));
router.patch("/:comparisonId/preference", handle(async (req, res) => {
  res.json({ success: true, comparison: await service.changePreference(req.user._id, req.params.comparisonId, req.body) });
}));
router.delete("/:comparisonId", handle(async (req, res) => {
  await service.deleteComparison(req.user._id, req.params.comparisonId);
  res.json({ success: true, message: "Saved comparison deleted." });
}));
router.use((error, _req, res, next) => {
  if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
  next(error);
});
module.exports = router;
