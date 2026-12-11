const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const {
  listLoanDevices,
} = require("../controllers/loanDeviceController");

const {
  listManagedLoanDevices,
  createManagedLoanDevice,
  updateManagedLoanDevice,
} = require("../controllers/loanDeviceManagementController");

const router = express.Router();

const managePool = [
  authenticateUser,
  authorizeRoles("Manager", "Admin"),
];

// Available-device browsing.
router.get("/", listLoanDevices);

// Protected pool management.
router.get("/manage", managePool, listManagedLoanDevices);
router.post("/", managePool, createManagedLoanDevice);
router.patch("/:deviceId", managePool, updateManagedLoanDevice);

module.exports = router;