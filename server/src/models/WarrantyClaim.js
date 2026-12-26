const mongoose = require('mongoose');
const { STATUSES } = require('../services/warrantyRules');
const OID = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema({
  claimNumber: { type: String, required: true, unique: true, immutable: true },
  customer: { type: OID, ref: 'User', required: true, immutable: true },
  originalCase: { type: OID, required: true, immutable: true },
  deliveryTask: { type: OID, ref: 'TransportTask', required: true, immutable: true },
  source: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  fault: { type: String, required: true, immutable: true },
  followupMethod: { type: String, enum: ['Walk-in', 'Pickup'], required: true, immutable: true },
  evidence: [{ filename: String, mimeType: String, size: Number }],
  status: { type: String, enum: STATUSES, default: 'Submitted', required: true },
  active: { type: Boolean, default: true, required: true },
  submittedAt: { type: Date, required: true, immutable: true },
  assessment: mongoose.Schema.Types.Mixed,
  reviewedAt: Date, reviewedBy: { type: OID, ref: 'User' },
  followUpCase: { type: OID, default: null },
  closedAt: Date, closedBy: { type: OID, ref: 'User' },
  finalOutcome: String, finalExplanation: String, resolution: mongoose.Schema.Types.Mixed,
  history: [{ _id: false, action: String, actor: { type: OID, ref: 'User' }, at: Date, notes: String }],
}, { timestamps: true, optimisticConcurrency: true });
schema.index({ originalCase: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ followUpCase: 1 }, { unique: true, partialFilterExpression: { followUpCase: { $type: 'objectId' } } });
schema.index({ customer: 1, submittedAt: -1, _id: -1 });
module.exports = mongoose.model('WarrantyClaim', schema);
