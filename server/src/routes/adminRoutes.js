const express = require("express");
const router = express.Router();

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const { createEmployee, getEmployees, updateEmployee, updateEmployeeStatus, } = require("../controllers/admin/userManagementController");

// Admin-only employee management.
router.post("/employees", authenticateUser, authorizeRoles("Admin"), createEmployee);
router.get("/employees", authenticateUser, authorizeRoles("Admin"), getEmployees);
router.patch("/employees/:id", authenticateUser, authorizeRoles("Admin"), updateEmployee);
router.patch("/employees/:id/status", authenticateUser, authorizeRoles("Admin"), updateEmployeeStatus);

module.exports = router;