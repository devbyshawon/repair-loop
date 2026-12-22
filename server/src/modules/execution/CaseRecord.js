const mongoose = require('mongoose');

// A deliberately limited view of Feature 1's existing collection. No case creation,
// alternate database, copied intake code, or second User/auth model is needed.
// Writes below use an explicit field allowlist and atomic __v comparisons.
const schema = new mongoose.Schema({
  caseNumber: String,
  customerUser: mongoose.Schema.Types.ObjectId,
  assignedTechnician: mongoose.Schema.Types.ObjectId,
  customer: { name: String },
  device: { category: String, brand: String, model: String, reportedFaults: String },
  intake: { receivedAt: Date },
  diagnosis: { findings: String, recommendedWork: String, unrepairable: Boolean },
  quotations: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  status: String,
  execution: { type: mongoose.Schema.Types.Mixed, default: undefined },
}, { collection: 'repaircases', timestamps: true, autoIndex: false });

module.exports = mongoose.model('ExecutionCaseRecord', schema);
