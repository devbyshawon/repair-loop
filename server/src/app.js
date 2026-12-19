const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");

const { createIntakeRouter } = require("./routes/intakeRoutes");
const inventoryRoutes = require("./routes/inventoryRoutes");
const purchaseOrderRoutes = require("./routes/purchaseOrderRoutes");
const supplierRoutes = require("./routes/supplierRoutes");

// F4: Temporary Device Lending
const loanDeviceRoutes = require("./routes/loanDeviceRoutes");
const loanRequestRoutes = require("./routes/loanRequestRoutes");
const loanAgreementRoutes = require("./routes/loanAgreementRoutes");

// F8: Repair Cost Comparison
const costComparisonRoutes = require("./routes/costComparisonRoutes");

const supplierClaimRoutes = require("./routes/supplierClaimRoutes");

// F15: Device Pickup, Delivery and Collection
const transportRoutes = require("./routes/transportRoutes");

const invoiceRoutes = require("./routes/invoiceRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const sslcommerzRoutes = require("./routes/sslcommerzRoutes");

// F13: Service Appointment Booking and Management
const appointmentRoutes = require("./routes/appointmentRoutes");

const errorMiddleware = require("./middleware/errorMiddleware");

const app = express();

app.use(
    cors({
        origin: process.env.CLIENT_URL || "http://localhost:5173",
    })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "RepairLoop API is running",
    });
});

// F5: Repair Execution
app.use("/api/execution", require("./modules/execution/routes")());
app.use("/api/rework", require("./modules/rework/routes")());

// Authentication and administration
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/appointments", appointmentRoutes);

// F1: Repair Intake & Assessment
app.use("/api/cases", createIntakeRouter());

// F2: Spare-Part Inventory
app.use("/api/inventory", inventoryRoutes);

// F4: Temporary Device Lending
app.use("/api/loan-devices", loanDeviceRoutes);
app.use("/api/loan-requests", loanRequestRoutes);
app.use("/api/loan-agreements", loanAgreementRoutes);

// F6: Purchase Orders
app.use("/api/purchase-orders", purchaseOrderRoutes);

// F11: Supplier Claims Management
app.use("/api/supplier-claims", supplierClaimRoutes);

// F3: Supplier Quotation Comparison
app.use("/api/suppliers", supplierRoutes);

// F7: Repair Invoicing and Payment
app.use("/api/invoices", invoiceRoutes);
app.use("/api/payments/sslcommerz", sslcommerzRoutes);
app.use("/api/payments", paymentRoutes);

// F8: Repair Cost Comparison
app.use("/api/cost-comparisons", costComparisonRoutes);

// F15: Device Pickup, Delivery and Collection
app.use("/api/transport", transportRoutes);

// Not found
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.originalUrl}`,
    });
});

// Global error handler
app.use(errorMiddleware);

module.exports = app;