const crypto = require("crypto");
const mongoose = require("mongoose");

const wholeNumber = (minimum = 0) => ({
    type: Number,
    required: true,
    min: minimum,
    validate: {
        validator: Number.isSafeInteger,
        message: "Quantity must be a safe whole number.",
    },
});

const planItemSchema = new mongoose.Schema({
    part: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Part",
        required: true,
    },
    partCode: {
        type: String,
        required: true,
        trim: true,
        maxlength: 50,
    },
    partName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 150,
    },
    targetLevel: wholeNumber(),
    availableQuantity: wholeNumber(),
    recentConsumption: wholeNumber(),
    alreadyOrderedQuantity: wholeNumber(),
    suggestedQuantity: wholeNumber(),
    plannedQuantity: wholeNumber(),
    adjustmentReason: {
        type: String,
        trim: true,
        default: "",
        maxlength: 1000,
    },
});

const replenishmentPlanSchema = new mongoose.Schema(
    {
        planNumber: {
            type: String,
            required: true,
            unique: true,
            immutable: true,
            default: () =>
                `RP-${crypto.randomUUID().toUpperCase()}`,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },
        note: {
            type: String,
            trim: true,
            default: "",
            maxlength: 1000,
        },
        items: {
            type: [planItemSchema],
            required: true,
            validate: {
                validator: (items) =>
                    items.length >= 1 && items.length <= 100,
                message: "A plan must contain 1 to 100 parts.",
            },
        },
        // These dates identify the repair-usage period
        // used when preparing this plan.
        usageFrom: {
            type: Date,
            required: true,
        },
        snapshotAt: {
            type: Date,
            required: true,
        },
        status: {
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
            default: "",
            maxlength: 1000,
        },
        operationKey: {
            type: String,
            required: true,
            unique: true,
            immutable: true,
            trim: true,
            maxlength: 100,
        },
        operationVersion: {
            ...wholeNumber(),
            default: 0,
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

replenishmentPlanSchema.pre("validate", function () {
    const items = this.items || [];
    const partIds = items.map((item) => String(item.part));

    if (new Set(partIds).size !== partIds.length) {
        this.invalidate(
            "items",
            "A part cannot appear twice in the same plan."
        );
    }

    if (!items.some((item) => item.plannedQuantity > 0)) {
        this.invalidate(
            "items",
            "Include at least one part with a positive planned quantity."
        );
    }

    for (const item of items) {
        if (
            item.plannedQuantity !== item.suggestedQuantity &&
            !item.adjustmentReason?.trim()
        ) {
            this.invalidate(
                "items",
                "Provide a reason for each changed suggestion."
            );
        }
    }

    if (
        this.usageFrom &&
        this.snapshotAt &&
        this.usageFrom > this.snapshotAt
    ) {
        this.invalidate(
            "usageFrom",
            "The usage period cannot start after the snapshot."
        );
    }

    if (
        this.status !== "PENDING" &&
        (!this.reviewedBy ||
            !this.reviewedAt ||
            !this.reviewReason?.trim())
    ) {
        this.invalidate(
            "status",
            "A reviewed plan requires a reviewer, date, and reason."
        );
    }
});

replenishmentPlanSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model(
    "ReplenishmentPlan",
    replenishmentPlanSchema
);