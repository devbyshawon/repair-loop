
const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
    {
        appointmentNumber: {
            type: String,
            required: true,
            unique: true,
            immutable: true,
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },
        serviceType: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AppointmentServiceType",
            required: true,
        },
        slot: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AppointmentSlot",
            required: true,
        },
        assignedPersonnel: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        deviceDescription: {
            type: String,
            required: true,
            trim: true,
            minlength: 5,
            maxlength: 1000,
        },
        status: {
            type: String,
            enum: ["BOOKED", "CANCELLED", "ATTENDED", "NO_SHOW"],
            default: "BOOKED",
        },
        bookingHistory: [
            {
                action: {
                    type: String,
                    enum: ["BOOKED", "RESCHEDULED", "CANCELLED"],
                    required: true,
                },
                previousSlot: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "AppointmentSlot",
                    default: null,
                },
                newSlot: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "AppointmentSlot",
                    default: null,
                },
                performedBy: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "User",
                    required: true,
                },
                note: {
                    type: String,
                    trim: true,
                    maxlength: 500,
                    default: "",
                },
                performedAt: {
                    type: Date,
                    default: Date.now,
                },
            },
        ],
        attendance: {
            recordedBy: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User",
                default: null,
            },
            recordedAt: {
                type: Date,
                default: null,
            },
            outcome: {
                type: String,
                enum: ["ATTENDED", "NO_SHOW"],
                default: null,
            },
            note: {
                type: String,
                trim: true,
                maxlength: 500,
                default: "",
            },
        },
        cancelledBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        cancelledAt: {
            type: Date,
            default: null,
        },
        cancellationReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: "",
        },
    },
    { timestamps: true }
);

appointmentSchema.index({
    customer: 1,
    createdAt: -1,
});

appointmentSchema.index({
    assignedPersonnel: 1,
    status: 1,
    createdAt: -1,
});

appointmentSchema.index({
    slot: 1,
    status: 1,
});

module.exports = mongoose.model(
    "Appointment",
    appointmentSchema
);
