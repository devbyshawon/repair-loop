const express = require("express");
const cors = require("cors");
const errorMiddleware = require("./middleware/errorMiddleware");
const app = express();

// Trust first reverse proxy (Render) so express-rate-limit reads real client IPs
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Standard security headers (zero-dependency; can be replaced with helmet later)
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    next();
});

// Authentication and administration
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const settingsRoutes = require("./routes/settingsRoutes");

// F1: Repair Intake & Assessment
const { createIntakeRouter } = require("./routes/intakeRoutes");

// F2: Spare-Part Inventory
const inventoryRoutes = require("./routes/inventoryRoutes");

// F3: Supplier Quotation Comparison
const supplierRoutes = require("./routes/supplierRoutes");

// F4: Temporary Device Lending
const loanDeviceRoutes = require("./routes/loanDeviceRoutes");
const loanRequestRoutes = require("./routes/loanRequestRoutes");
const loanAgreementRoutes = require("./routes/loanAgreementRoutes");

// F5: Repair Execution
const executionRoutes = require("./modules/execution/routes");

// F6: Purchase Orders
const purchaseOrderRoutes = require("./routes/purchaseOrderRoutes");

// F7: Repair Invoicing and Payment
const invoiceRoutes = require("./routes/invoiceRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const sslcommerzRoutes = require("./routes/sslcommerzRoutes");

// F8: Repair Cost Comparison
const costComparisonRoutes = require("./routes/costComparisonRoutes");

// F9: Failed Test Rework
const reworkRoutes = require("./modules/rework/routes");

// F10: Repair Operations & Reports
const createReportsRouter = require("./modules/reports/routes");

// F11: Supplier Claims Management
const supplierClaimRoutes = require("./routes/supplierClaimRoutes");

// F12: Stock Replenishment Planning
const replenishmentRoutes = require("./routes/replenishmentRoutes");

// F13: Service Appointment Booking and Management
const appointmentRoutes = require("./routes/appointmentRoutes");

// F14: Service Complaints and Charge Dispute Resolution
const complaintRoutes = require("./routes/complaintRoutes");

// F15: Device Pickup, Delivery and Collection
const transportRoutes = require("./routes/transportRoutes");

// F16: Warranty Claims
const { createWarrantyRouter } = require("./routes/warrantyRoutes");

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

app.use(
    cors({
        origin(origin, callback) {
            if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ""))) {
                return callback(null, true);
            }
            return callback(null, false);
        },
    })
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "RepairLoop API is running",
    });
});

// Authentication and administration
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/settings", settingsRoutes);

// F1: Repair Intake & Assessment
app.use("/api/cases", createIntakeRouter());

// F2: Spare-Part Inventory
app.use("/api/inventory", inventoryRoutes);

// F3: Supplier Quotation Comparison
app.use("/api/suppliers", supplierRoutes);

// F4: Temporary Device Lending
app.use("/api/loan-devices", loanDeviceRoutes);
app.use("/api/loan-requests", loanRequestRoutes);
app.use("/api/loan-agreements", loanAgreementRoutes);

// F5: Repair Execution
app.use("/api/execution", executionRoutes());

// F6: Purchase Orders
app.use("/api/purchase-orders", purchaseOrderRoutes);

// F7: Repair Invoicing and Payment
app.use("/api/invoices", invoiceRoutes);
app.use("/api/payments/sslcommerz", sslcommerzRoutes);
app.use("/api/payments", paymentRoutes);

// F8: Repair Cost Comparison
app.use("/api/cost-comparisons", costComparisonRoutes);

// F9: Failed Test Rework
app.use("/api/rework", reworkRoutes());

// F10: Repair Operations Reports
app.use("/api/reports", createReportsRouter());

// F11: Supplier Claims Management
app.use("/api/supplier-claims", supplierClaimRoutes);

// F12: Stock Replenishment Planning
app.use("/api/replenishment-plans", replenishmentRoutes);

// F13: Service Appointment Booking and Management
app.use("/api/appointments", appointmentRoutes);

// F14: Service Complaints and Charge Dispute Resolution
app.use("/api/complaints", complaintRoutes);

// F15: Device Pickup, Delivery and Collection
app.use("/api/transport", transportRoutes());

// F16: Repair Warranty Claims and Follow-Up Resolution
app.use("/api/warranty-claims", createWarrantyRouter());

// Not found
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found.",
    });
});

// Global error handler
app.use(errorMiddleware);

module.exports = app;