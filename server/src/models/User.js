const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: [true, "Full name is required"],
            trim: true,
            minlength: 2,
            maxlength: 100,
        },

        email: {
            type: String,
            required: [true, "Email is required"],
            unique: true,
            lowercase: true,
            trim: true,
        },

        phone: {
            type: String,
            required: function () {return this.authProvider === "local";},
            trim: true,
        },

        password: {
            type: String,
            required: function () {return this.authProvider === "local";},
            select: false,
        },

        passwordResetToken: {
            type: String,
            default: null,
            select: false,
        },

        passwordResetExpires: {
            type: Date,
            default: null,
            select: false,
        },

        passwordResetLastSentAt: {
            type: Date,
            default: null,
            select: false,
        },

        role: {
            type: String,
            enum: ["Customer", "Manager", "Technician", 
                "Inventory Officer", "Delivery Staff", "Admin",],
            default: "Customer",
            required: true,
        },

        isActive: {
            type: Boolean,
            default: true,
        },

        isEmailVerified: {
            type: Boolean,
            default: false,
        },

        emailVerificationToken: {
            type: String,
            default: null,
            select: false,
        },

        emailVerificationExpires: {
            type: Date,
            default: null,
            select: false,
        },

        emailVerificationLastSentAt: {
            type: Date,
            default: null,
            select: false,
        },

        acceptedTerms: {
            type: Boolean,
            required: true,
            default: false,
        },
        googleId: {
            type: String,
            unique: true,
            sparse: true,
            trim: true,
        },

        authProvider: {
            type: String,
            enum: ["local", "google"],
            default: "local",
        },
    },
    {
        timestamps: true,
    }
);

const User = mongoose.model("User", userSchema);

module.exports = User;