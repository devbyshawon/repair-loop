const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');

const photoSchema = new mongoose.Schema({
  filename: String,
  mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'] },
  size: Number,
  data: { type: Buffer, select: false },
  uploadedAt: { type: Date, default: Date.now },
});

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
  diagnosis: {
    findings: String, faultyComponents: String, recommendedWork: String,
    estimatedParts: { type: Number, min: 0 }, estimatedLabour: { type: Number, min: 0 },
    assessedAt: Date, unrepairable: { type: Boolean, default: false }, unrepairableReason: String,
  },
  status: { type: String, default: 'Submitted' },
  // Read-only compatibility with cases from the complete personal application.
  // No quotation or execution endpoints are included in this delivery.
  quotations: { type: [mongoose.Schema.Types.Mixed], default: undefined },
}, { timestamps: true, optimisticConcurrency: true, collection: 'repaircases' });

caseSchema.pre('validate', function () {
  if (!this.caseNumber) this.caseNumber = `RL-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
});
caseSchema.set('toJSON', { transform(_doc, result) {
  for (const photo of result.conditionPhotos || []) delete photo.data;
  return result;
} });

module.exports = mongoose.model('RepairCase', caseSchema);
