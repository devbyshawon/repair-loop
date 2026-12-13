const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const { createInvoice, getInvoices, getInvoiceById, 
    addInvoiceAdjustment, } = require("../controllers/invoiceController");

const router = express.Router();

const invoiceAccess = authorizeRoles("Customer", "Manager", "Admin");
const invoiceManagement = authorizeRoles("Manager", "Admin");

router.use(authenticateUser);

router.post("/", invoiceManagement, createInvoice);
router.get("/", invoiceAccess, getInvoices);
router.get("/:id", invoiceAccess, getInvoiceById);
router.patch("/:id/adjustments", invoiceManagement, addInvoiceAdjustment);

module.exports = router;