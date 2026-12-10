const mongoose = require("mongoose");

const loanRequestSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    device: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LoanDevice",
      required: true,
    },

    contactName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    contactPhone: {
      type: String,
      required: true,
      trim: true,
      match: [
        /^\+?[0-9]{7,15}$/,
        "Please provide a valid phone number.",
      ],
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected", "Cancelled"],
      default: "Pending",
      required: true,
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

    decisionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    loanAgreement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LoanAgreement",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Supports listing a customer's requests.
loanRequestSchema.index({ customer: 1, createdAt: -1 });

// Prevents duplicate pending requests for the same customer and device.
loanRequestSchema.index(
  { customer: 1, device: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "Pending" },
  }
);

module.exports = mongoose.model("LoanRequest", loanRequestSchema);