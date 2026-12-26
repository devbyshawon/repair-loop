const LoanAgreement = require("../models/LoanAgreement");

function loanError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function asDate(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function getLoanTiming(agreement, asOf = new Date()) {
  const currentTime = asDate(asOf);

  if (!currentTime) {
    throw loanError(400, "Invalid reference date.");
  }

  const issuedAt = asDate(agreement.issuedAt);
  const dueDate = asDate(agreement.dueDate);
  const receivedAt = asDate(agreement.receivedAt);

  const outstandingStatuses = ["Issued", "ReturnRequested"];

  const isOverdue = Boolean(
    outstandingStatuses.includes(agreement.status) &&
    !agreement.closedAt &&
    !receivedAt &&
    issuedAt &&
    dueDate &&
    currentTime > dueDate
  );

  const wasReturnedLate = Boolean(
    issuedAt &&
    dueDate &&
    receivedAt &&
    receivedAt > dueDate
  );

  return {
    isOverdue,
    overdueSince: isOverdue ? dueDate : null,
    wasReturnedLate,
  };
}

// Internal query: future staff API routes must authorize access first.
async function listOverdueLoans({
  asOf = new Date(),
  page = 1,
  limit = 20,
} = {}) {
  const currentTime = asDate(asOf);

  if (!currentTime) {
    throw loanError(400, "Invalid reference date.");
  }

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw loanError(400, "Invalid pagination settings.");
  }

  const filter = {
    status: { $in: ["Issued", "ReturnRequested"] },
    issuedAt: { $ne: null },
    dueDate: { $lt: currentTime, $ne: null },
    receivedAt: null,
    closedAt: null,
  };

  const [agreements, total] = await Promise.all([
    LoanAgreement.find(filter)
      .select(
        "request customer device status issuedAt dueDate " +
        "returnRequestedAt receivedAt closedAt"
      )
      .sort({ dueDate: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    LoanAgreement.countDocuments(filter),
  ]);

  return {
    page,
    limit,
    total,
    agreements: agreements.map((agreement) => ({
      ...agreement,
      ...getLoanTiming(agreement, currentTime),
    })),
  };
}

module.exports = {
  getLoanTiming,
  listOverdueLoans,
};