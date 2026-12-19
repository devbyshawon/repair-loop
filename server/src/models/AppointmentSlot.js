
const mongoose = require("mongoose");

const appointmentSlotSchema = new mongoose.Schema(
    {
        serviceType: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AppointmentServiceType",
            required: true,
        },
        assignedPersonnel: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        startAt: {
            type: Date,
            required: true,
        },
        endAt: {
            type: Date,
            required: true,
        },
        capacity: {
            type: Number,
            required: true,
            min: 1,
            max: 1000,
            validate: Number.isInteger,
        },
        bookedCount: {
            type: Number,
            default: 0,
            min: 0,
            validate: Number.isInteger,
        },
        status: {
            type: String,
            enum: ["OPEN", "CLOSED"],
            default: "OPEN",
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

appointmentSlotSchema.index({
    serviceType: 1,
    startAt: 1,
    status: 1,
});

appointmentSlotSchema.index({
    assignedPersonnel: 1,
    startAt: 1,
    endAt: 1,
});

appointmentSlotSchema.pre("validate", function () {
    if (
        this.startAt &&
        this.endAt &&
        this.endAt <= this.startAt
    ) {
        this.invalidate(
            "endAt",
            "Appointment slot end time must be after its start time."
        );
    }

    if (this.bookedCount > this.capacity) {
        this.invalidate(
            "capacity",
            "Capacity cannot be lower than the current booking count."
        );
    }
});

module.exports = mongoose.model(
    "AppointmentSlot",
    appointmentSlotSchema
);