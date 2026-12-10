const { fail, editable } = require('./validation');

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
  for (const key of ['_id', 'caseNumber', 'customer', 'customerUser', 'assignedTechnician', 'device', 'intake', 'conditionPhotos', 'diagnosis', 'status', 'createdAt', 'updatedAt', '__v']) {
    if (data[key] !== undefined) result[key] = data[key];
  }
  result.canEditAssessment = ['Manager', 'Admin', 'Technician'].includes(user.role) && editable(record);
  result.canAssignTechnician = ['Manager', 'Admin'].includes(user.role) && editable(record);
  return result;
}

module.exports = { caseScope, caseJson };
