const mongoose = require('mongoose');
// Narrow adapter over the same F1/F5 repaircases collection. Never creates cases.
const schema = new mongoose.Schema({
  caseNumber: String, customerUser: mongoose.Schema.Types.ObjectId,
  assignedTechnician: mongoose.Schema.Types.ObjectId,
  customer: { name: String },
  device: { category: String, brand: String, model: String, reportedFaults: String },
  intake: { receivedAt: Date }, diagnosis: { unrepairable: Boolean, findings: String },
  quotations: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  status: String, execution: mongoose.Schema.Types.Mixed, rework: mongoose.Schema.Types.Mixed,
}, { collection: 'repaircases', timestamps: true, autoIndex: false });
module.exports = mongoose.model('ReworkCaseRecord', schema);
