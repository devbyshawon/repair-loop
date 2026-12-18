const mongoose = require("mongoose");
const { MAX_AMOUNT, PREFERENCES } = require("../services/costComparisonRules");

const snapshotSchema = new mongoose.Schema({
  caseNumber: String,
  device: { category: String, brand: String, model: String },
  version: { type: Number, required: true }, total: { type: Number, required: true, min: 0, max: MAX_AMOUNT },
  status: String, issuedAt: Date, validUntil: Date, scope: String,
}, { _id: false });
const comparisonSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  repairCase: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  scenarioName: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
  quotation: { type: snapshotSchema, required: true, immutable: true },
  replacementPrice: { type: Number, required: true, min: 0.01, max: MAX_AMOUNT, immutable: true },
  budget: { type: Number, required: true, min: 0, max: MAX_AMOUNT, immutable: true },
  preferredOption: { type: String, enum: PREFERENCES, default: "Undecided" },
}, { timestamps: true, collection: "costcomparisons" });
comparisonSchema.index({ customer: 1, createdAt: -1, _id: -1 });
module.exports = mongoose.model("CostComparison", comparisonSchema);
