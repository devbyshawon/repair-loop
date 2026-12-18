const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const { initiatePayment, getPayments, getPaymentById, 
    recordManualPayment, approveHeldPayment, } = require("../controllers/paymentController");

const router = express.Router();

const paymentAccess = authorizeRoles("Customer", "Manager", "Admin");
const paymentManagement = authorizeRoles("Manager", "Admin");

router.use(authenticateUser);

router.post("/initiate", authorizeRoles("Customer"), initiatePayment);
router.get("/", paymentAccess, getPayments);
router.get("/:id", paymentAccess, getPaymentById);
router.post("/manual", paymentManagement, recordManualPayment);
router.patch("/:id/approve-held", paymentManagement, approveHeldPayment);

module.exports = router;