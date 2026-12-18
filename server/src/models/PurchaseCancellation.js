const mongoose = require("mongoose");

const purchaseCancellationSchema = new mongoose.Schema(
    {
        purchaseOrder: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseOrder",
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
        cancelledBy: {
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
    },
    {
        timestamps: {
            createdAt: true,
            updatedAt: false,
        },
    }
);

purchaseCancellationSchema.index({
    purchaseOrder: 1,
    createdAt: -1,
});

module.exports = mongoose.model(
    "PurchaseCancellation",
    purchaseCancellationSchema
);