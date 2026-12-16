const mongoose = require("mongoose");

const supplierClaimEventSchema = new mongoose.Schema(
    {
        claim: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "SupplierClaim",
            required: true,
            immutable: true,
        },
        type: {
            type: String,
            enum: [
                "SUBMITTED",
                "SUPPLIER_RESPONSE",
                "DECISION",
                "CLOSED",
            ],
            required: true,
            immutable: true,
        },
        previousStatus: {
            type: String,
            enum: [
                "OPEN",
                "SUBMITTED",
                "APPROVED",
                "REJECTED",
                "CLOSED",
            ],
            required: true,
            immutable: true,
        },
        nextStatus: {
            type: String,
            enum: [
                "OPEN",
                "SUBMITTED",
                "APPROVED",
                "REJECTED",
                "CLOSED",
            ],
            required: true,
            immutable: true,
        },
        note: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000,
            immutable: true,
        },
        approvedResolution: {
            type: String,
            enum: ["", "REPLACEMENT", "CREDIT"],
            default: "",
            immutable: true,
        },
        returnRequired: {
            type: Boolean,
            required: true,
            default: false,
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

supplierClaimEventSchema.index({
    claim: 1,
    createdAt: 1,
    _id: 1,
});

module.exports = mongoose.model(
    "SupplierClaimEvent",
    supplierClaimEventSchema
);