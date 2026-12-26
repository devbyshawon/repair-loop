const { fail, editable } = require('./intakeValidation');
const { canQuote, latestQuote } = require('./intakeQuotation');

// Feature-specific record scope; authentication and role middleware remain shared.
function caseScope(user) {
  if (['Manager', 'Admin'].includes(user.role)) return {};
  if (user.role === 'Customer') return { customerUser: user._id };
  if (user.role === 'Technician') return { assignedTechnician: user._id };
  fail('You do not have permission to access repair cases.', 403);
}

function caseJson(record, user) {
  const data = record.toJSON();
  const result = {};
  for (const key of ['_id', 'caseNumber', 'customer', 'customerUser', 'assignedTechnician', 'device', 'intake', 'conditionPhotos', 'diagnosis', 'warrantyFollowup', 'status', 'createdAt', 'updatedAt', '__v']) {
    if (data[key] !== undefined) result[key] = data[key];
  }
  result.canEditAssessment = ['Manager', 'Admin', 'Technician'].includes(user.role) && editable(record);
  result.canAssignTechnician = ['Manager', 'Admin'].includes(user.role) && editable(record);
  const staff = ['Manager', 'Admin', 'Technician'].includes(user.role);
  if (staff) {
    for (const key of ['aiSuggestions', 'aiPhotoId', 'aiAnalysisId', 'aiAnalysedAt', 'aiAnalysedBy', 'aiModel']) {
      if (data[key] !== undefined) result[key] = data[key];
    }
  }
  result.quotations = data.quotations || [];
  result.canAnalysePhoto = staff && editable(record);
  result.canIssueQuotation = ['Manager', 'Admin'].includes(user.role) && canQuote(record);
  const current = latestQuote(record);
  const customerDecision = user.role === 'Customer' && String(record.customerUser) === String(user._id);
  const walkInDecision = ['Manager', 'Admin'].includes(user.role) && !record.customerUser;
  result.canRespondQuotation = record.status === 'Awaiting approval' && current?.status === 'Pending' && (customerDecision || walkInDecision);
  result.recordingWalkInDecision = !!(result.canRespondQuotation && walkInDecision);
  return result;
}

module.exports = { caseScope, caseJson };
