const mongoose = require("mongoose");

const LoanDevice = require("../models/LoanDevice");
const LoanAgreement = require("../models/LoanAgreement");
const User = require("../models/User");

const {
  normalizeConditionRecord,
} = require("./loanLifecycleService");

function loanError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function accessorySignature(items) {
  return JSON.stringify(
    items.map((item) => item.trim().toLowerCase()).sort()
  );
}

// Internal service: the calling API must authorize staff first.
// actorId must come from the authenticated user.
async function inspectLoanReturn({
  agreementId,
  actorId,
  accepted,
  returnCondition,
  discrepancies = "",
}) {
  if (!mongoose.isObjectIdOrHexString(agreementId)) {
    throw loanError(400, "Invalid loan agreement ID.");
  }

  if (!mongoose.isObjectIdOrHexString(actorId)) {
    throw loanError(400, "Invalid inspecting user ID.");
  }

  if (typeof accepted !== "boolean") {
    throw loanError(400, "An acceptance decision is required.");
  }

  if (
    typeof discrepancies !== "string" ||
    discrepancies.trim().length > 2000
  ) {
    throw loanError(
      400,
      "Discrepancy notes must contain no more than 2000 characters."
    );
  }

  const discrepancyNotes = discrepancies.trim();
  const conditionRecord = normalizeConditionRecord(returnCondition);

  if (!accepted && !discrepancyNotes) {
    throw loanError(
      400,
      "Explain why the return has not been accepted."
    );
  }

  await LoanDevice.init();
  await LoanAgreement.init();

  return mongoose.connection.transaction(async (session) => {
    const inspectingUserExists = await User.exists({
      _id: actorId,
    }).session(session);

    if (!inspectingUserExists) {
      throw loanError(404, "Inspecting user not found.");
    }

    const agreement = await LoanAgreement.findById(agreementId)
      .session(session);

    if (!agreement) {
      throw loanError(404, "Loan agreement not found.");
    }

    if (
      agreement.status !== "AwaitingInspection" ||
      agreement.closedAt ||
      !agreement.receivedAt ||
      !agreement.handoverCondition
    ) {
      throw loanError(
        409,
        "The device must be received before its return can be inspected."
      );
    }

    const conditionChanged =
      agreement.handoverCondition.condition !== conditionRecord.condition;

    const accessoriesChanged =
      accessorySignature(agreement.handoverCondition.accessories) !==
      accessorySignature(conditionRecord.accessories);

    if (
      (conditionChanged || accessoriesChanged) &&
      !discrepancyNotes
    ) {
      throw loanError(
        400,
        "Record the condition or accessory differences before continuing."
      );
    }

    const inspectedAt = new Date();

    if (inspectedAt < agreement.receivedAt) {
      throw loanError(409, "The return receipt date is invalid.");
    }

    const deviceChanges = {
      status: accepted ? "Available" : "AwaitingInspection",
      condition: conditionRecord.condition,
      conditionNotes: conditionRecord.notes,
      accessories: conditionRecord.accessories,
    };

    if (accepted) {
      deviceChanges.activeLoan = null;
    }

    const deviceUpdate = await LoanDevice.updateOne(
      {
        _id: agreement.device,
        status: "AwaitingInspection",
        activeLoan: agreement._id,
      },
      {
        $set: deviceChanges,
      },
      {
        session,
        runValidators: true,
      }
    );

    if (deviceUpdate.matchedCount !== 1) {
      throw loanError(
        409,
        "The device is not awaiting inspection for this agreement."
      );
    }

    agreement.returnCondition = conditionRecord;
    agreement.discrepancies = discrepancyNotes;
    agreement.inspectedBy = actorId;
    agreement.inspectedAt = inspectedAt;

    agreement.inspectionHistory.push({
      inspectedBy: actorId,
      inspectedAt,
      accepted,
      condition: conditionRecord,
      discrepancies: discrepancyNotes,
    });

    if (accepted) {
      agreement.status = "Returned";
      agreement.closedAt = inspectedAt;
    }

    await agreement.save({ session });

    return agreement.toObject();
  });
}

module.exports = {
  inspectLoanReturn,
};