const mongoose = require("mongoose");

const stockMovementSchema = new mongoose.Schema(
    {
        part: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Part",
            required: true,
            immutable: true,
        },

        type: {
            type: String,
            enum: [
                "OPENING",
                "RECEIPT",
                "DAMAGE",
                "ADJUSTMENT_IN",
                "ADJUSTMENT_OUT",
                "REPAIR_ISSUE",
            ],
            required: true,
            immutable: true,
        },

        // Always positive; the movement type determines the direction.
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

        balanceAfter: {
            type: Number,
            required: true,
            min: 0,
            immutable: true,
            validate: {
                validator: Number.isSafeInteger,
                message: "Balance must be a non-negative whole number.",
            },
        },

        reason: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
            immutable: true,
        },

        recordedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },

        approvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            immutable: true,
            required: function () {
                return [
                    "ADJUSTMENT_IN",
                    "ADJUSTMENT_OUT",
                ].includes(this.type);
            },
        },

        // Links a receipt, repair, or adjustment to its movement.
        reference: {
            type: String,
            trim: true,
            maxlength: 200,
            immutable: true,
        },

        // Prevents the same operation from changing stock twice.
        operationKey: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            maxlength: 200,
            immutable: true,
        },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
    }
);

stockMovementSchema.index({ part: 1, createdAt: -1 });

// Each part can have only one opening stock record.
stockMovementSchema.index(
    { part: 1, type: 1 },
    {
        unique: true,
        partialFilterExpression: { type: "OPENING" },
    }
);

module.exports = mongoose.model("StockMovement", stockMovementSchema);