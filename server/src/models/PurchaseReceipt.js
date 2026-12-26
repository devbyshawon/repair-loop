const mongoose = require("mongoose");

const quantityField = () => ({
    type: Number,
    required: true,
    default: 0,
    min: 0,
    immutable: true,
    validate: {
        validator: Number.isSafeInteger,
        message: "Quantity must be a non-negative whole number.",
    },
});

const purchaseReceiptSchema = new mongoose.Schema(
    {
        purchaseOrder: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseOrder",
            required: true,
            immutable: true,
        },
        part: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Part",
            required: true,
            immutable: true,
        },

        acceptedQuantity: quantityField(),
        damagedQuantity: quantityField(),
        incorrectQuantity: quantityField(),

        // An observation of missing items, not an order cancellation.
        shortageQuantity: quantityField(),

        reason: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
            immutable: true,
        },
        receivedAt: {
            type: Date,
            required: true,
            immutable: true,
        },
        recordedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },

        // Present only when this receipt increases usable inventory.
        stockMovement: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StockMovement",
            default: null,
            immutable: true,
            required: function () {
                return this.acceptedQuantity > 0;
            },
        },

        // Prevent the same submission from being recorded twice.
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

purchaseReceiptSchema.pre("validate", function () {
    const total =
        this.acceptedQuantity +
        this.damagedQuantity +
        this.incorrectQuantity +
        this.shortageQuantity;

    if (!Number.isSafeInteger(total) || total <= 0) {
        this.invalidate(
            "acceptedQuantity",
            "Record at least one accepted, damaged, incorrect, or missing item."
        );
    }

    if (
        this.acceptedQuantity === 0 &&
        this.stockMovement
    ) {
        this.invalidate(
            "stockMovement",
            "A receipt without accepted items cannot increase inventory."
        );
    }
});

purchaseReceiptSchema.index({
    purchaseOrder: 1,
    createdAt: -1,
});

module.exports = mongoose.model(
    "PurchaseReceipt",
    purchaseReceiptSchema
);