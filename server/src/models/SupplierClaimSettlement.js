const mongoose = require("mongoose");

const wholeNumber = () => ({
    type: Number,
    required: true,
    default: 0,
    min: 0,
    immutable: true,
    validate: {
        validator: Number.isSafeInteger,
        message: "Value must be a non-negative safe whole number.",
    },
});

const supplierClaimSettlementSchema = new mongoose.Schema(
    {
        claim: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "SupplierClaim",
            required: true,
            immutable: true,
        },
        type: {
            type: String,
            enum: ["RETURN", "REPLACEMENT", "CREDIT"],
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

        // Supplier credit is recorded in paisa.
        amountMinor: wholeNumber(),

        externalReference: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
            immutable: true,
        },
        note: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000,
            immutable: true,
        },
        occurredAt: {
            type: Date,
            required: true,
            immutable: true,
        },

        // Every accepted replacement must have an inventory audit record.
        stockMovement: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StockMovement",
            default: null,
            immutable: true,
            required: function () {
                return this.type === "REPLACEMENT";
            },
        },

        // Used when a replacement also fulfils outstanding order quantity.
        purchaseReceipt: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseReceipt",
            default: null,
            immutable: true,
        },

        // Used when supplier credit cancels outstanding order quantity.
        purchaseCancellation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseCancellation",
            default: null,
            immutable: true,
        },

        recordedBy: {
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

supplierClaimSettlementSchema.pre("validate", function () {
    if (this.type !== "CREDIT" && this.amountMinor !== 0) {
        this.invalidate(
            "amountMinor",
            "Only a credit settlement can record a credit amount."
        );
    }

    if (this.type !== "REPLACEMENT" && this.stockMovement) {
        this.invalidate(
            "stockMovement",
            "Only an accepted replacement can increase usable stock."
        );
    }

    if (this.type !== "REPLACEMENT" && this.purchaseReceipt) {
        this.invalidate(
            "purchaseReceipt",
            "Only a replacement can create a purchase receipt."
        );
    }

    if (this.type !== "CREDIT" && this.purchaseCancellation) {
        this.invalidate(
            "purchaseCancellation",
            "Only supplier credit can link a purchase cancellation."
        );
    }
});

supplierClaimSettlementSchema.index({
    claim: 1,
    createdAt: 1,
    _id: 1,
});

// Prevent recording the same credit note twice for the same claim.
supplierClaimSettlementSchema.index(
    {
        claim: 1,
        type: 1,
        externalReference: 1,
    },
    {
        unique: true,
        partialFilterExpression: { type: "CREDIT" },
    }
);

module.exports = mongoose.model(
    "SupplierClaimSettlement",
    supplierClaimSettlementSchema
);