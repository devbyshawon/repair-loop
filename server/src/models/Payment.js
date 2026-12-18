const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
    {
        invoice: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Invoice",
            required: true,
            index: true,
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        amountPaisa: {
            type: Number,
            required: true,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: "Payment amount must be an integer in paisa.",
            },
        },
        paymentMethod: {
            type: String,
            enum: ["SSLCOMMERZ", "Cash", "Bank Transfer"],
            required: true,
        },
        paymentType: {
            type: String,
            enum: ["Deposit", "Partial", "Full", "Settlement"],
            required: true,
        },
        transactionId: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        gatewayTransactionId: { type: String, default: null, trim: true },
        gatewaySessionKey: { type: String, default: null },
        gatewayValidationId: { type: String, default: null },
        status: {
            type: String,
            enum: ["Pending", "Initiated", "Success", "Failed", "Cancelled", "On Hold"],
            default: "Pending",
            required: true,
        },
        currency: {
            type: String,
            enum: ["BDT"],
            default: "BDT",
            required: true,
        },
        gatewayResponse: {
            type: mongoose.Schema.Types.Mixed,
            default: null,
        },
        verifiedAt: { type: Date, default: null },
        paidAt: { type: Date, default: null },
    },
    { timestamps: true }
);

paymentSchema.index(
    { gatewayTransactionId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            gatewayTransactionId: { $type: "string" },
        },
    }
);

module.exports = mongoose.model("Payment", paymentSchema);