const mongoose = require("mongoose");

const LoanDevice = require("../models/LoanDevice");
const LoanRequest = require("../models/LoanRequest");
const LoanAgreement = require("../models/LoanAgreement");
const User = require("../models/User");

function loanError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validateIds(requestId, actorId) {
  if (!mongoose.isObjectIdOrHexString(requestId)) {
    throw loanError(400, "Invalid loan request ID.");
  }

  if (!mongoose.isObjectIdOrHexString(actorId)) {
    throw loanError(400, "Invalid reviewing user ID.");
  }
}

// Internal service functions.
// Future API routes must authenticate and authorize the reviewer first.
// actorId must come from the authenticated user, never the request body.

async function approveLoanRequest({
  requestId,
  actorId,
  lendingTerms,
}) {
  validateIds(requestId, actorId);

  if (
    typeof lendingTerms !== "string" ||
    !lendingTerms.trim() ||
    lendingTerms.trim().length > 4000
  ) {
    throw loanError(
      400,
      "Lending terms must contain 1 to 4000 characters."
    );
  }

  // Prepare collections and indexes before starting the transaction.
  await LoanDevice.init();
  await LoanRequest.init();
  await LoanAgreement.init();

  try {
    return await mongoose.connection.transaction(async (session) => {
      const reviewerExists = await User.exists({
        _id: actorId,
      }).session(session);

      if (!reviewerExists) {
        throw loanError(404, "Reviewing user not found.");
      }

      const request = await LoanRequest.findById(requestId)
        .session(session);

      if (!request) {
        throw loanError(404, "Loan request not found.");
      }

      if (request.status !== "Pending" || request.loanAgreement) {
        throw loanError(409, "Only pending requests can be approved.");
      }

      const approvedAt = new Date();

      const agreement = new LoanAgreement({
        request: request._id,
        customer: request.customer,
        device: request.device,
        lendingTerms: lendingTerms.trim(),
        status: "Reserved",
        approvedBy: actorId,
        approvedAt,
      });

      // Only an available device without an active loan can be reserved.
      const reservation = await LoanDevice.updateOne(
        {
          _id: request.device,
          status: "Available",
          activeLoan: null,
        },
        {
          $set: {
            status: "Reserved",
            activeLoan: agreement._id,
          },
        },
        {
          session,
          runValidators: true,
        }
      );

      if (reservation.matchedCount !== 1) {
        throw loanError(
          409,
          "This device is no longer available for approval."
        );
      }

      await agreement.save({ session });

      request.status = "Approved";
      request.reviewedBy = actorId;
      request.reviewedAt = approvedAt;
      request.decisionReason = "";
      request.loanAgreement = agreement._id;

      await request.save({ session });

      return agreement.toObject();
    });
  } catch (error) {
    if (error.code === 11000) {
      throw loanError(
        409,
        "An agreement already exists for this request or device."
      );
    }

    throw error;
  }
}

async function rejectLoanRequest({
  requestId,
  actorId,
  reason,
}) {
  validateIds(requestId, actorId);

  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.trim().length > 1000
  ) {
    throw loanError(
      400,
      "A rejection reason of 1 to 1000 characters is required."
    );
  }

  const reviewerExists = await User.exists({ _id: actorId });

  if (!reviewerExists) {
    throw loanError(404, "Reviewing user not found.");
  }

  const request = await LoanRequest.findOneAndUpdate(
    {
      _id: requestId,
      status: "Pending",
      loanAgreement: null,
    },
    {
      $set: {
        status: "Rejected",
        reviewedBy: actorId,
        reviewedAt: new Date(),
        decisionReason: reason.trim(),
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    }
  );

  if (!request) {
    throw loanError(
      409,
      "The request was not found or is no longer pending."
    );
  }

  return request.toObject();
}

module.exports = {
  approveLoanRequest,
  rejectLoanRequest,
};