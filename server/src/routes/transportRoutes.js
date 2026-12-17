const express = require("express");
const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const service = require("../services/transportService");
const { createReverseGeocoder } = require("../services/transportGeocoding");
const { ROLES } = require("../services/transportRules");

function createTransportRouter({ reverseGeocode = createReverseGeocoder() } = {}) {
  const router = express.Router(), budgets = new Map();
  const run = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
  router.use(authenticateUser, authorizeRoles(...ROLES));
  router.use((req, res, next) => {
    if (req.user.role === "Customer" && !req.user.isEmailVerified) return res.status(403).json({ success: false, message: "Verify your email before requesting transport." });
    next();
  });
  router.get("/options", authorizeRoles("Customer"), run(async (req, res) => res.json({ options: await service.taskOptions(req.user._id) })));
  router.get("/staff", authorizeRoles("Manager", "Admin"), run(async (req, res) => res.json({ staff: await service.deliveryStaff(req.user._id) })));
  router.post("/reverse-geocode", authorizeRoles("Customer"), run(async (req, res) => {
    const now = Date.now(), key = String(req.user._id);
    for (const [id, item] of budgets) if (item.until <= now) budgets.delete(id);
    const budget = budgets.get(key) || { until: now + 60000, count: 0 };
    budget.count += 1; budgets.set(key, budget);
    if (budget.count > 30) return res.status(429).json({ message: "Too many address lookups. Please wait a minute." });
    res.json(await reverseGeocode(req.body));
  }));
  router.get("/", run(async (req, res) => res.json(await service.listTasks(req.user._id, req.query))));
  router.get("/:taskId", run(async (req, res) => res.json({ task: await service.getTask(req.user._id, req.params.taskId) })));
  router.post("/", authorizeRoles("Customer"), run(async (req, res) => res.status(201).json({ task: await service.createTask(req.user._id, req.body) })));
  router.patch("/:taskId/assignment", authorizeRoles("Manager", "Admin"), run(async (req, res) => res.json({ task: await service.assignTask(req.user._id, req.params.taskId, req.body) })));
  router.post("/:taskId/complete", authorizeRoles("Delivery Staff"), run(async (req, res) => res.json({ task: await service.completeTask(req.user._id, req.params.taskId, req.body) })));
  router.post("/:taskId/cancel", authorizeRoles("Manager", "Admin"), run(async (req, res) => res.json({ task: await service.cancelTask(req.user._id, req.params.taskId, req.body) })));
  router.use((error, _req, res, next) => {
    if (error.code === 11000) return res.status(409).json({ message: "A task already exists for this device handover." });
    if (error.name === "VersionError") return res.status(409).json({ message: "Task changed. Refresh before continuing." });
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    next(error);
  });
  return router;
}
module.exports = { createTransportRouter };
