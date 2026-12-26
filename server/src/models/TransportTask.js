const mongoose = require("mongoose");
const { TYPES } = require("../services/transportRules");
const audit = new mongoose.Schema({ action: String, actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  at: { type: Date, required: true }, notes: String, assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" } }, { _id: false });
const schema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  type: { type: String, enum: TYPES, required: true, immutable: true },
  sourceFamily: { type: String, enum: ["Repair", "Loan"], required: true, immutable: true },
  sourceId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  sourceLabel: { type: String, required: true, immutable: true },
  deviceLabel: { type: String, required: true, immutable: true },
  contact: { name: { type: String, required: true }, phone: { type: String, required: true } },
  location: { latitude: { type: Number, required: true }, longitude: { type: Number, required: true },
    address: { type: String, required: true }, confirmed: { type: Boolean, required: true } },
  status: { type: String, enum: ["Pending", "Completed", "Cancelled"], default: "Pending", required: true },
  active: { type: Boolean, default: true, required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  completedAt: { type: Date, default: null }, completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  cancelledAt: { type: Date, default: null }, cancellationReason: { type: String, default: "" },
  history: { type: [audit], default: [] },
}, { timestamps: true, optimisticConcurrency: true });
// Completion retains this lock: the same handover cannot be repeated. Cancellation releases it.
schema.index({ type: 1, sourceId: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ sourceFamily: 1, sourceId: 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });
schema.index({ customer: 1, createdAt: -1 });
schema.index({ assignedTo: 1, status: 1, createdAt: -1 });
module.exports = mongoose.model("TransportTask", schema);
