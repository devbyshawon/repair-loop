const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const loanDeviceRoutes = require("./routes/loanDeviceRoutes");
const loanRequestRoutes = require("./routes/loanRequestRoutes");
const loanAgreementRoutes = require("./routes/loanAgreementRoutes");
const costComparisonRoutes = require("./routes/costComparisonRoutes");
const { createTransportRouter } = require("./routes/transportRoutes");
const { createWarrantyRouter } = require("./routes/warrantyRoutes");
const { createIntakeRouter } = require("./modules/intake/routes");
const createExecutionRouter = require("./modules/execution/routes");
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

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/loan-devices", loanDeviceRoutes);
app.use("/api/loan-requests", loanRequestRoutes);
app.use("/api/loan-agreements", loanAgreementRoutes);
app.use("/api/cost-comparisons", costComparisonRoutes);
app.use("/api/transport", createTransportRouter());
app.use("/api/cases", createIntakeRouter());
app.use("/api/execution", createExecutionRouter());
app.use("/api/warranty-claims", createWarrantyRouter());

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
});

app.use(errorMiddleware);

module.exports = app;
