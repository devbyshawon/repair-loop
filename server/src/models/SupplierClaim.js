const crypto = require("node:crypto");
const mongoose = require("mongoose");

const supplierClaimSchema = new mongoose.Schema(
    {
        claimNumber: {
            type: String,
            required: true,
            unique: true,
            immutable: true,
            default: () => `SC-${crypto.randomUUID().toUpperCase()}`,
        },

        purchaseReceipt: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseReceipt",
            required: true,
            immutable: true,
        },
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

        // These values will be copied from the original purchase order.
        supplierName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
            immutable: true,
        },
        offerReference: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200,
            immutable: true,
        },
        warrantyTerms: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
            immutable: true,
        },
        unitCostMinor: {
            type: Number,
            required: true,
            min: 0,
            immutable: true,
            validate: {
                validator: Number.isSafeInteger,
                message: "Unit cost must be a non-negative whole paisa value.",
            },
        },

        /*
         * ACCEPTED_STOCK: accepted earlier, then found defective.
         * DAMAGED_ON_ARRIVAL: already excluded from usable stock.
         */
        origin: {
            type: String,
            enum: ["ACCEPTED_STOCK", "DAMAGED_ON_ARRIVAL"],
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
                message: "Claim quantity must be a positive whole number.",
            },
        },
        defectDescription: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000,
            immutable: true,
        },

        // Staff-entered supporting evidence, such as inspection notes.
        evidenceNote: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000,
            immutable: true,
        },

        requestedResolution: {
            type: String,
            enum: ["REPLACEMENT", "CREDIT"],
            required: true,
            immutable: true,
        },

        // Links the stock removal for previously accepted items.
        quarantineMovement: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StockMovement",
            default: null,
            immutable: true,
            required: function () {
                return this.origin === "ACCEPTED_STOCK";
            },
        },

        status: {
            type: String,
            enum: [
                "OPEN",
                "SUBMITTED",
                "APPROVED",
                "REJECTED",
                "CLOSED",
            ],
            default: "OPEN",
            required: true,
        },

        createdBy: {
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
        operationVersion: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Operation version must be a safe whole number.",
            },
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

supplierClaimSchema.add({
    supplierResponse: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: "",
    },
    approvedResolution: {
        type: String,
        enum: ["", "REPLACEMENT", "CREDIT"],
        default: "",
    },
    returnRequired: {
        type: Boolean,
        required: true,
        default: false,
    },
    decisionNote: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: "",
    },
    decidedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
    },
    decidedAt: {
        type: Date,
        default: null,
    },
    submittedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
    },
    submittedAt: {
        type: Date,
        default: null,
    },
});

supplierClaimSchema.add({
    returnedQuantity: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Returned quantity must be a safe whole number.",
        },
    },
    replacementQuantity: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Replacement quantity must be a safe whole number.",
        },
    },
    creditedQuantity: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Credited quantity must be a safe whole number.",
        },
    },
    creditAmountMinor: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Credit amount must be a safe whole paisa value.",
        },
    },
    closureNote: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: "",
    },
    closedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
    },
    closedAt: {
        type: Date,
        default: null,
    },
});

supplierClaimSchema.pre("validate", function () {
    if (this.returnedQuantity > this.quantity) {
        this.invalidate(
            "returnedQuantity",
            "Returned quantity cannot exceed the claim quantity."
        );
    }

    const resolvedQuantity =
        this.replacementQuantity + this.creditedQuantity;

    if (
        !Number.isSafeInteger(resolvedQuantity) ||
        resolvedQuantity > this.quantity
    ) {
        this.invalidate(
            "replacementQuantity",
            "Replacement and credited quantities cannot exceed the claim quantity."
        );
    }
});

supplierClaimSchema.pre("validate", function () {
    if (
        this.origin === "DAMAGED_ON_ARRIVAL" &&
        this.quarantineMovement
    ) {
        this.invalidate(
            "quarantineMovement",
            "Items damaged on arrival must not be removed from usable stock again."
        );
    }
});

supplierClaimSchema.index({ purchaseReceipt: 1, origin: 1 });
supplierClaimSchema.index({ status: 1, createdAt: -1 });
supplierClaimSchema.index({ part: 1, createdAt: -1 });

module.exports = mongoose.model(
    "SupplierClaim",
    supplierClaimSchema
);