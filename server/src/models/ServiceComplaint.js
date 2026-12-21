const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");

const evidenceSchema = new mongoose.Schema(
    {
        filename: {
            type: String,
            required: true,
            maxlength: 180,
        },
        mimeType: {
            type: String,
            enum: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
            required: true,
        },
        size: {
            type: Number,
            required: true,
            min: 1,
            max: 5 * 1024 * 1024,
        },
        data: {
            type: Buffer,
            required: true,
            select: false,
        },
        uploadedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        uploadedAt: {
            type: Date,
            default: Date.now,
        },
    },
    { timestamps: false }
);

const activitySchema = new mongoose.Schema(
    {
        action: {
            type: String,
            enum: ["Complaint Submitted", "Investigation Started", "Information Requested",
                "Customer Response", "Investigation Updated", "Complaint Resolved",
                "Complaint Rejected", "Billing Correction Applied"],
            required: true,
        },
        note: {
            type: String,
            required: true,
            trim: true,
            maxlength: 4000,
        },
        actor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        actorName: {
            type: String,
            required: true,
            maxlength: 100,
        },
        actorRole: {
            type: String,
            enum: ["Customer", "Manager", "Admin"],
            required: true,
        },
        createdAt: {
            type: Date,
            default: Date.now,
        },
    },
    { _id: true }
);

const resolutionSchema = new mongoose.Schema(
    {
        findings: {
            type: String,
            trim: true,
            maxlength: 8000,
        },
        decision: {
            type: String,
            enum: ["Resolved", "Rejected"],
        },
        correctiveAction: {
            type: String,
            trim: true,
            maxlength: 4000,
        },
        resolvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        resolvedAt: Date,
    },
    { _id: false }
);

const billingCorrectionSchema = new mongoose.Schema(
    {
        approved: {
            type: Boolean,
            default: false,
        },
        adjustmentType: {
            type: String,
            enum: ["Discount", "Additional Charge"],
        },
        amountPaisa: {
            type: Number,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: "Correction amount must be integer paisa.",
            },
        },
        reason: {
            type: String,
            trim: true,
            maxlength: 2000,
        },
        approvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        approvedAt: Date,
    },
    { _id: false }
);

const complaintSchema = new mongoose.Schema(
    {
        complaintNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
            immutable: true,
        },
        repairCase: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "RepairCase",
            required: true,
            index: true,
            immutable: true,
        },
        invoice: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Invoice",
            default: null,
            index: true,
            immutable: true,
        },
        category: {
            type: String,
            enum: ["Service Delay", "Agreed Work", "Invoice Charge", "Other"],
            required: true,
        },
        subject: {
            type: String,
            required: true,
            trim: true,
            minlength: 5,
            maxlength: 150,
        },
        description: {
            type: String,
            required: true,
            trim: true,
            minlength: 10,
            maxlength: 5000,
        },
        status: {
            type: String,
            enum: ["Submitted", "Under Review", "Awaiting Customer",
                "Resolved", "Rejected"],
            default: "Submitted",
            index: true,
        },
        evidence: {
            type: [evidenceSchema],
            default: [],
        },
        activity: {
            type: [activitySchema],
            default: [],
        },
        resolution: {
            type: resolutionSchema,
            default: () => ({}),
        },
        billingCorrection: {
            type: billingCorrectionSchema,
            default: () => ({}),
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
        collection: "servicecomplaints",
    }
);

complaintSchema.index({ customer: 1, createdAt: -1, });
complaintSchema.index({ status: 1, createdAt: -1, });
complaintSchema.set("toJSON", {
    transform(_doc, result) {
        for (const item of result.evidence || []) {
            delete item.data;
        }
        return result;
    },
});

complaintSchema.pre("validate", function () {
    if (!this.complaintNumber) {
        const year = new Date().getFullYear();
        this.complaintNumber =
            `CMP-${year}-${randomUUID().slice(0, 8).toUpperCase()}`;
    }
});

module.exports = mongoose.model("ServiceComplaint", complaintSchema);