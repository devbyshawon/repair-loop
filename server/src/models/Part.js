const mongoose = require("mongoose");

const partSchema = new mongoose.Schema(
    {
        partCode: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true,
            maxlength: 50,
        },

        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },

        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },

        compatibleModels: {
            type: [{
                type: String,
                trim: true,
                required: true,
            }],
            required: true,
            validate: {
                validator: (models) => models.length > 0,
                message: "At least one compatible model is required.",
            },
        },

        // Cost per unit in BDT.
        unitCost: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isFinite,
                message: "Unit cost must be a finite number.",
            },
        },

        reorderLevel: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Reorder level must be a whole number.",
            },
        },

        // Updated together with stock movement records.
        availableQuantity: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Available quantity must be a whole number.",
            },
        },
    },
    {
        timestamps: true,
    }
);

module.exports = mongoose.model("Part", partSchema);