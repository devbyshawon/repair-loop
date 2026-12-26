const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  claim: { type: mongoose.Schema.Types.ObjectId, ref: 'WarrantyClaim', required: true, immutable: true, index: true },
  ordinal: { type: Number, required: true, immutable: true },
  data: { type: Buffer, required: true, select: false, immutable: true },
}, { timestamps: true });
schema.index({ claim: 1, ordinal: 1 }, { unique: true });
module.exports = mongoose.model('WarrantyEvidence', schema);
