const crypto = require("crypto");
const mongoose = require("mongoose");

const wholeNumber = (minimum, defaultValue) => {
    const field = {
        type: Number,
        required: true,
        min: minimum,
        validate: {
            validator: Number.isSafeInteger,
            message: "Value must be a safe whole number.",
        },
    };

    if (defaultValue !== undefined) {
        field.default = defaultValue;
    }

    return field;
};

const selectedOfferSchema = new mongoose.Schema(
    {
        source: {
            type: String,
            enum: ["DEMO", "F3"],
            required: true,
        },
        reference: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200,
        },
        supplierName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },
        specification: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },
        offeredQuantity: wholeNumber(1),

        // Money is stored in paisa: 100 paisa = 1 BDT.
        unitCostMinor: wholeNumber(0),
        deliveryChargeMinor: wholeNumber(0),

        expectedDeliveryDate: {
            type: Date,
            required: true,
        },
        warrantyTerms: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },
    },
    { _id: false }
);

const purchaseOrderSchema = new mongoose.Schema(
    {
        orderNumber: {
            type: String,
            required: true,
            unique: true,
            immutable: true,
            default: () => `PO-${crypto.randomUUID().toUpperCase()}`,
        },
        part: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Part",
            required: true,
            immutable: true,
        },

        // Preserve the offer terms used when preparing this order.
        selectedOffer: {
            type: selectedOfferSchema,
            required: true,
            immutable: true,
        },

        orderedQuantity: {
            ...wholeNumber(1),
            immutable: true,
        },
        acceptedQuantity: wholeNumber(0, 0),
        cancelledQuantity: wholeNumber(0, 0),

        approvalStatus: {
            type: String,
            enum: ["PENDING", "APPROVED", "REJECTED"],
            default: "PENDING",
            required: true,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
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

        emailStatus: {
            type: String,
            enum: [
                "NOT_SENT",
                "SENDING",
                "SENT",
                "FAILED",
                "UNKNOWN",
            ],
            default: "NOT_SENT",
            required: true,
        },
        emailAcceptedAt: {
            type: Date,
            default: null,
        },

        // Updated by order operations to coordinate concurrent changes.
        operationVersion: wholeNumber(0, 0),
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

purchaseOrderSchema.pre("validate", function () {
    if (
        this.selectedOffer &&
        this.orderedQuantity > this.selectedOffer.offeredQuantity
    ) {
        this.invalidate(
            "orderedQuantity",
            "Order quantity cannot exceed the selected offer quantity."
        );
    }

    const accountedQuantity =
        this.acceptedQuantity + this.cancelledQuantity;

    if (
        !Number.isSafeInteger(accountedQuantity) ||
        accountedQuantity > this.orderedQuantity
    ) {
        this.invalidate(
            "acceptedQuantity",
            "Accepted and cancelled quantities cannot exceed the order quantity."
        );
    }
});

purchaseOrderSchema.index({ approvalStatus: 1, createdAt: -1 });
purchaseOrderSchema.index({ part: 1, createdAt: -1 });

module.exports = mongoose.model(
    "PurchaseOrder",
    purchaseOrderSchema
);