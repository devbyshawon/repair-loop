const mongoose = require("mongoose");

const supplierRequirementSchema = new mongoose.Schema(
    {
        partId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Part",
            default: null,
            immutable: true,
        },
        partName: {
            type: String,
            required: true,
            trim: true,
        },
        deviceModel: {
            type: String,
            required: true,
            trim: true,
        },
        requiredSpecification: {
            type: String,
            required: true,
            trim: true,
        },
        specificationCode: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
        },
        requiredQuantity: {
            type: Number,
            required: true,
            min: 1,
            validate: {
                validator: Number.isInteger,
                message: "Required quantity must be an integer",
            },
        },
        status: {
            type: String,
            enum: ["open", "selected"],
            default: "open",
        },
        offerRevision: {
            type: Number,
            default: 0,
            min: 0,
        },

        purchaseOrderRevision: {
            type: Number,
            default: 0,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Purchase order revision must be a safe integer.",
            },
        },

        selectedOfferId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "SupplierOffer",
            default: null,
        },
        selectedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        selectionReason: {
            type: String,
            trim: true,
            default: null,
        },
        selectedAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

module.exports = mongoose.model(
    "SupplierRequirement",
    supplierRequirementSchema
);