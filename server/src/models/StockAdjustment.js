const mongoose = require("mongoose");

const stockAdjustmentSchema = new mongoose.Schema(
    {
        part: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Part",
            required: true,
            immutable: true,
        },

        direction: {
            type: String,
            enum: ["IN", "OUT"],
            required: true,
            immutable: true,
        },

        quantity: {
            type: Number,
            required: true,
            min: 1,
            immutable: true,
            validate: {
                validator: Number.isSafeInteger,
                message: "Quantity must be a positive whole number.",
            },
        },

        reason: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
            immutable: true,
        },

        requestedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },

        status: {
            type: String,
            enum: ["PENDING", "APPROVED", "REJECTED"],
            default: "PENDING",
            required: true,
        },

        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        reviewedAt: {
            type: Date,
            default: null,
        },

        reviewReason: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: "",
        },

        movement: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StockMovement",
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

stockAdjustmentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model(
    "StockAdjustment",
    stockAdjustmentSchema
);