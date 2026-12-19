const mongoose = require("mongoose");

const LoanDevice = require("../models/LoanDevice");
const LoanAgreement = require("../models/LoanAgreement");
const User = require("../models/User");

function loanError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validateIds(agreementId, userId) {
  if (!mongoose.isObjectIdOrHexString(agreementId)) {
    throw loanError(400, "Invalid loan agreement ID.");
  }

  if (!mongoose.isObjectIdOrHexString(userId)) {
    throw loanError(400, "Invalid user ID.");
  }
}

// Customer ownership is checked inside this service.
// Future API routes must also authenticate the customer.
async function requestLoanReturn({ agreementId, customerId }) {
  validateIds(agreementId, customerId);

  await LoanDevice.init();
  await LoanAgreement.init();

  return mongoose.connection.transaction(async (session) => {
    const agreement = await LoanAgreement.findOne({
      _id: agreementId,
      customer: customerId,
    }).session(session);

    if (!agreement) {
      throw loanError(404, "Loan agreement not found.");
    }

    if (agreement.status !== "Issued" || agreement.closedAt) {
      throw loanError(
        409,
        "A return can only be requested for an issued loan."
      );
    }

    const issuedDevice = await LoanDevice.exists({
      _id: agreement.device,
      status: "Issued",
      activeLoan: agreement._id,
    }).session(session);

    if (!issuedDevice) {
      throw loanError(
        409,
        "The device is not issued under this agreement."
      );
    }

    agreement.status = "ReturnRequested";
    agreement.returnRequestedAt = new Date();

    await agreement.save({ session });

    return agreement.toObject();
  });
}

// Internal staff service.
// Future API routes must authenticate and authorize staff first.
// actorId must come from the authenticated user.
//
// An optional existing transaction session allows F15 to record
// transport collection and F4 physical receipt atomically.
async function receiveLoanReturn({ agreementId, actorId, session = null }) {
  validateIds(agreementId, actorId);

  await LoanDevice.init();
  await LoanAgreement.init();

  const receiveReturn = async (activeSession) => {
    const receivingUserExists = await User.exists({
      _id: actorId,
    }).session(activeSession);

    if (!receivingUserExists) {
      throw loanError(404, "Receiving user not found.");
    }

    const agreement = await LoanAgreement.findById(agreementId)
      .session(activeSession);

    if (!agreement) {
      throw loanError(404, "Loan agreement not found.");
    }

    const receivableStatuses = ["Issued", "ReturnRequested"];

    if (
      !receivableStatuses.includes(agreement.status) ||
      agreement.closedAt
    ) {
      throw loanError(
        409,
        "Only issued loans can be received for inspection."
      );
    }

    const receivedAt = new Date();

    if (
      !agreement.issuedAt ||
      receivedAt < agreement.issuedAt
    ) {
      throw loanError(409, "The agreement has no valid issue record.");
    }

    const deviceUpdate = await LoanDevice.updateOne(
      {
        _id: agreement.device,
        status: "Issued",
        activeLoan: agreement._id,
      },
      {
        $set: {
          status: "AwaitingInspection",
        },
      },
      {
        session: activeSession,
        runValidators: true,
      }
    );

    if (deviceUpdate.matchedCount !== 1) {
      throw loanError(
        409,
        "The device is not issued under this agreement."
      );
    }

    agreement.status = "AwaitingInspection";
    agreement.receivedBy = actorId;
    agreement.receivedAt = receivedAt;

    await agreement.save({ session: activeSession });

    return agreement.toObject();
  };

  // F15 supplies its existing transaction session.
  // Do not start a nested transaction.
  if (session) {
    return receiveReturn(session);
  }

  // Existing F4 callers retain the original transaction behavior.
  return mongoose.connection.transaction(receiveReturn);
}

module.exports = {
  requestLoanReturn,
  receiveLoanReturn,
};