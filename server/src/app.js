const express = require("express");
const cors = require("cors");
const loanRequestRoutes = require("./routes/loanRequestRoutes");
const authRoutes = require("./routes/authRoutes");
const loanDeviceRoutes = require("./routes/loanDeviceRoutes");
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
app.use("/api/loan-devices", loanDeviceRoutes);
app.use("/api/loan-requests", loanRequestRoutes);

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.originalUrl}`,
    });
});

app.use(errorMiddleware);

module.exports = app;