const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');

const photoSchema = new mongoose.Schema({
  filename: String,
  mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'] },
  size: Number,
  data: { type: Buffer, select: false },
  uploadedAt: { type: Date, default: Date.now },
});

const suggestionSchema = new mongoose.Schema({
  label: String, originalLabel: String, confidence: String,
  decision: { type: String, enum: ['Pending', 'Accepted', 'Rejected'], default: 'Pending' },
  reviewed: { type: Boolean, default: false },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, reviewedAt: Date,
});
const quotationItem = new mongoose.Schema({
  description: String, type: { type: String, enum: ['Part', 'Labour'] }, quantity: Number, unitPrice: Number,
}, { _id: false });
const quotationSchema = new mongoose.Schema({
  version: Number, items: [quotationItem], total: Number, scope: String, warrantyTerms: String,
  warrantyDurationDays: { type: Number, default: null, min: 0, max: 1095, validate: { validator: value => value === null || Number.isSafeInteger(value), message: 'Warranty duration must be whole days.' } },
  validUntil: Date, createdAt: { type: Date, default: Date.now }, supersededAt: Date,
  status: { type: String, enum: ['Pending', 'Accepted', 'Rejected', 'Superseded'], default: 'Pending' },
  basedOnCaseVersion: Number, basedOnAssessmentAt: Date,
  issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  respondedAt: Date, decisionNote: String,
  respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  decisionSource: { type: String, enum: ['Customer portal', 'Recorded customer confirmation'] },
}, { _id: false });

const caseSchema = new mongoose.Schema({
  caseNumber: { type: String, unique: true },
  customerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  assignedTechnician: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  customer: { name: String, email: String, phone: String },
  device: {
    category: String, brand: String, model: String, serialNumber: String,
    accessories: [String], reportedFaults: String, photos: [String],
  },
  intake: {
    method: { type: String, enum: ['Walk-in', 'Pickup'], default: 'Walk-in' },
    receivedAt: Date, physicalCondition: String,
  },
  conditionPhotos: [photoSchema],
  aiSuggestions: [suggestionSchema], aiPhotoId: String, aiAnalysisId: String, aiAnalysedAt: Date,
  aiAnalysedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  aiModel: String,
  diagnosis: {
    findings: String, faultyComponents: String, recommendedWork: String,
    estimatedParts: { type: Number, min: 0 }, estimatedLabour: { type: Number, min: 0 },
    assessedAt: Date, unrepairable: { type: Boolean, default: false }, unrepairableReason: String,
  },
  // F16 links follow-ups; customers cannot supply this server-owned linkage.
  warrantyFollowup: { type: mongoose.Schema.Types.Mixed, immutable: true },
  status: { type: String, default: 'Submitted' },
  quotations: { type: [quotationSchema], default: undefined },
}, { timestamps: true, optimisticConcurrency: true, collection: 'repaircases' });

caseSchema.pre('validate', function () {
  if (!this.caseNumber) this.caseNumber = `RL-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
});
caseSchema.set('toJSON', { transform(_doc, result) {
  for (const photo of result.conditionPhotos || []) delete photo.data;
  return result;
} });

module.exports = mongoose.model('RepairCase', caseSchema);
