const mongoose = require("mongoose");

const loanDeviceSchema = new mongoose.Schema(
  {
    deviceCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 40,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    category: {
      type: String,
      required: true,
      enum: ["Smartphone", "Laptop", "Tablet", "Other"],
    },

    brand: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },

    model: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    accessories: {
      type: [{ type: String, trim: true, maxlength: 100 }],
      default: [],
    },

    condition: {
      type: String,
      required: true,
      enum: ["Excellent", "Good", "Fair"],
      default: "Good",
    },

    conditionNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    status: {
      type: String,
      enum: [
        "Available",
        "Reserved",
        "Issued",
        "AwaitingInspection",
        "Unavailable",
      ],
      default: "Available",
      required: true,
    },

    activeLoan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LoanAgreement",
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("LoanDevice", loanDeviceSchema);