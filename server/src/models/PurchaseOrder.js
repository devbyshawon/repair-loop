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

        // Optional F12 links. Ordinary F6 orders need no plan.
        replenishmentPlan: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ReplenishmentPlan",
            immutable: true,
        },
        replenishmentItem: {
            type: mongoose.Schema.Types.ObjectId,
            immutable: true,
        },
        replenishmentOperationKey: {
            type: String,
            trim: true,
            maxlength: 100,
            immutable: true,
        },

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

    const hasAnyPlanLink = Boolean(
        this.replenishmentPlan ||
        this.replenishmentItem ||
        this.replenishmentOperationKey
    );

    if (
        hasAnyPlanLink &&
        (
            !this.replenishmentPlan ||
            !this.replenishmentItem ||
            !this.replenishmentOperationKey?.trim()
        )
    ) {
        this.invalidate(
            "replenishmentPlan",
            "A plan-linked order requires a plan, item, and operation key."
        );
    }
});

purchaseOrderSchema.index({ approvalStatus: 1, createdAt: -1 });
purchaseOrderSchema.index({ part: 1, createdAt: -1 });

purchaseOrderSchema.index({
    replenishmentPlan: 1,
    replenishmentItem: 1,
    approvalStatus: 1,
});

purchaseOrderSchema.index(
    { replenishmentOperationKey: 1 },
    {
        unique: true,
        partialFilterExpression: {
            replenishmentOperationKey: { $type: "string" },
        },
    }
);

module.exports = mongoose.model(
    "PurchaseOrder",
    purchaseOrderSchema
);