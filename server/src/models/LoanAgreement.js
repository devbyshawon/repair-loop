const mongoose = require("mongoose");

const conditionRecordSchema = new mongoose.Schema(
  {
    condition: {
      type: String,
      enum: ["Excellent", "Good", "Fair"],
      required: true,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    accessories: {
      type: [
        {
          type: String,
          trim: true,
          maxlength: 100,
        },
      ],
      default: [],
    },
  },
  {
    _id: false,
  }
);

const loanAgreementSchema = new mongoose.Schema(
  {
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LoanRequest",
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

    device: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LoanDevice",
      required: true,
      immutable: true,
    },

    lendingTerms: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },

    status: {
      type: String,
      enum: [
        "Reserved",
        "Issued",
        "ReturnRequested",
        "AwaitingInspection",
        "Returned",
        "Cancelled",
      ],
      default: "Reserved",
      required: true,
    },

    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    approvedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },

    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    issuedAt: {
      type: Date,
      default: null,
    },

    dueDate: {
      type: Date,
      default: null,
    },

    handoverCondition: {
      type: conditionRecordSchema,
      default: null,
    },

    returnRequestedAt: {
      type: Date,
      default: null,
    },

    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    receivedAt: {
      type: Date,
      default: null,
    },

    returnCondition: {
      type: conditionRecordSchema,
      default: null,
    },

    discrepancies: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    inspectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    inspectedAt: {
      type: Date,
      default: null,
    },
        inspectionHistory: {
      type: [
        {
          inspectedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
          },

          inspectedAt: {
            type: Date,
            required: true,
          },

          accepted: {
            type: Boolean,
            required: true,
          },

          condition: {
            type: conditionRecordSchema,
            required: true,
          },

          discrepancies: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: "",
          },
        },
      ],
      default: [],
    },
    closedAt: {
      type: Date,
      default: null,
    },

    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Only one unclosed agreement may exist for a device.
loanAgreementSchema.index(
  { device: 1 },
  {
    unique: true,
    partialFilterExpression: { closedAt: null },
  }
);

// Supports listing a customer's agreements.
loanAgreementSchema.index({ customer: 1, createdAt: -1 });

// Supports finding issued loans past their due date.
loanAgreementSchema.index({ status: 1, dueDate: 1 });

module.exports = mongoose.model(
  "LoanAgreement",
  loanAgreementSchema
);