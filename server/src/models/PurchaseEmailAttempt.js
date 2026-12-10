const mongoose = require("mongoose");

const purchaseEmailAttemptSchema = new mongoose.Schema(
    {
        purchaseOrder: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseOrder",
            required: true,
            immutable: true,
        },
        requestedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },
        operationKey: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            maxlength: 100,
            immutable: true,
        },
        recipient: {
            type: String,
            required: true,
            trim: true,
            immutable: true,
        },
        sender: {
            type: String,
            required: true,
            trim: true,
            immutable: true,
        },
        status: {
            type: String,
            enum: ["SENDING", "SENT", "FAILED", "UNKNOWN"],
            required: true,
            default: "SENDING",
        },
        httpStatus: {
            type: Number,
            default: null,
        },
        providerMessageId: {
            type: String,
            maxlength: 500,
            default: "",
        },
        message: {
            type: String,
            maxlength: 1000,
            default: "",
        },
        completedAt: {
            type: Date,
            default: null,
        },

        // Preserve the original result if an uncertain attempt is
        // later checked manually against SendGrid activity.
        resolvedAs: {
            type: String,
            enum: ["", "SENT", "FAILED"],
            default: "",
        },
        resolvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        resolvedAt: {
            type: Date,
            default: null,
        },
        resolutionNote: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: "",
        },
    },
    { timestamps: true }
);

// Only one active sending attempt is allowed per purchase order.
purchaseEmailAttemptSchema.index(
    { purchaseOrder: 1 },
    {
        unique: true,
        partialFilterExpression: { status: "SENDING" },
    }
);

purchaseEmailAttemptSchema.index({
    purchaseOrder: 1,
    createdAt: -1,
});

module.exports = mongoose.model(
    "PurchaseEmailAttempt",
    purchaseEmailAttemptSchema
);