
const mongoose = require("mongoose");

const appointmentServiceTypeSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 100,
        },
        code: {
            type: String,
            required: true,
            uppercase: true,
            trim: true,
            match: /^[A-Z0-9_-]{2,30}$/,
        },
        description: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: "",
        },
        durationMinutes: {
            type: Number,
            required: true,
            min: 5,
            max: 480,
            validate: Number.isInteger,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
    },
    { timestamps: true }
);

appointmentServiceTypeSchema.index(
    { code: 1 },
    { unique: true }
);

module.exports = mongoose.model(
    "AppointmentServiceType",
    appointmentServiceTypeSchema
);