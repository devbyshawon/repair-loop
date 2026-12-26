function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function text(value, label, max = 4000, required = true) {
  if (!required && (value === undefined || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    fail(`${label} is ${required ? 'required' : 'invalid'} (up to ${max} characters).`);
  }
  return value.trim();
}

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object.`);
  return value;
}

function keys(value, allowed, label) {
  object(value, label);
  if (Object.keys(value).some(key => !allowed.includes(key))) fail(`Unsupported ${label} field.`);
}

const EDITABLE = ['Submitted', 'Received', 'Assessing'];

// Historical quotation/execution records remain readable, but this first phase cannot edit them.
function editable(record) {
  return EDITABLE.includes(record.status) && !record.quotations?.length;
}

function assessmentPatch(record, body, now = new Date()) {
  keys(body, ['intake', 'diagnosis', 'status', 'expectedVersion'], 'assessment');
  if (!editable(record)) fail('This case has advanced beyond intake and assessment and is read-only here.', 409);
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== record.__v) {
    fail('The case changed. Reopen it before saving.', 409);
  }
  if (!body.intake && !body.diagnosis && !body.status) fail('Provide an assessment update.');
  const intake = { ...(record.intake?.toObject?.() || record.intake || {}) };
  const diagnosis = { ...(record.diagnosis?.toObject?.() || record.diagnosis || {}) };
  if (body.intake) {
    keys(body.intake, ['receivedAt', 'physicalCondition'], 'intake');
    if ('receivedAt' in body.intake) {
      const value = body.intake.receivedAt;
      if (!value) {
        if (intake.receivedAt) fail('An existing receipt date cannot be removed.');
        intake.receivedAt = undefined;
      } else {
        if (typeof value !== 'string') fail('Provide a valid receipt date.');
        const receivedAt = new Date(value);
        if (!Number.isFinite(receivedAt.getTime()) || receivedAt > now) fail('Receipt date must be valid and cannot be in the future.');
        intake.receivedAt = receivedAt;
      }
    }
    if ('physicalCondition' in body.intake) intake.physicalCondition = text(body.intake.physicalCondition, 'Physical condition', 4000, false);
  }
  if (body.diagnosis) {
    keys(body.diagnosis, ['findings', 'faultyComponents', 'recommendedWork', 'estimatedParts', 'estimatedLabour', 'unrepairable', 'unrepairableReason'], 'diagnosis');
    for (const field of ['findings', 'faultyComponents', 'recommendedWork', 'unrepairableReason']) {
      if (field in body.diagnosis) diagnosis[field] = text(body.diagnosis[field], field, 4000, false);
    }
    for (const field of ['estimatedParts', 'estimatedLabour']) {
      if (field in body.diagnosis) {
        const value = body.diagnosis[field];
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail('Estimated costs must be non-negative numbers.');
        diagnosis[field] = value;
      }
    }
    if ('unrepairable' in body.diagnosis) {
      if (typeof body.diagnosis.unrepairable !== 'boolean') fail('Unrepairable must be true or false.');
      diagnosis.unrepairable = body.diagnosis.unrepairable;
    }
    diagnosis.assessedAt = now;
  }
  let status = body.status || record.status;
  if (![...EDITABLE, 'Closed - unrepairable'].includes(status)) fail('Unsupported intake status.');
  if (diagnosis.unrepairable) {
    text(diagnosis.unrepairableReason, 'Reason the device cannot be repaired');
    if (!intake.receivedAt) fail('Confirm physical receipt before closing an unrepairable case.');
    status = 'Closed - unrepairable';
  } else if (status === 'Closed - unrepairable') fail('Mark the device unrepairable and provide a reason first.');
  if (['Received', 'Assessing'].includes(status) && !intake.receivedAt) fail('Confirm physical receipt first.');
  if (record.status !== 'Submitted' && status === 'Submitted') fail('A received case cannot return to Submitted.');
  if (intake.receivedAt && status === 'Submitted') status = body.diagnosis ? 'Assessing' : 'Received';
  return { intake, diagnosis, status };
}

function checkVersion(record, expectedVersion) {
  if (!Number.isInteger(expectedVersion) || expectedVersion !== record.__v) fail('The case changed. Reopen it before saving.', 409);
}

module.exports = { fail, requireText: text, object, keys, checkVersion, editable, assessmentPatch };
