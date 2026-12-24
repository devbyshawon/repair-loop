const express = require("express");
const router = express.Router();

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const { createEmployee, getEmployees, updateEmployee, 
    updateEmployeeStatus, } = require("../controllers/userManagementController");

router.post("/employees", authenticateUser, authorizeRoles("Admin", "Manager"), createEmployee);
router.get("/employees", authenticateUser, authorizeRoles("Admin", "Manager"), getEmployees);
router.patch("/employees/:id", authenticateUser, authorizeRoles("Admin", "Manager"), updateEmployee);
router.patch("/employees/:id/status", authenticateUser, authorizeRoles("Admin", "Manager"), updateEmployeeStatus);

module.exports = router;