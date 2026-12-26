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

function normalizeConditionRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw loanError(400, "A condition record is required.");
  }

  const conditions = ["Excellent", "Good", "Fair"];

  if (!conditions.includes(record.condition)) {
    throw loanError(400, "Invalid device condition.");
  }

  const notes = record.notes === undefined ? "" : record.notes;

  if (typeof notes !== "string" || notes.trim().length > 2000) {
    throw loanError(
      400,
      "Condition notes must contain no more than 2000 characters."
    );
  }

  if (
    !Array.isArray(record.accessories) ||
    record.accessories.length > 50 ||
    record.accessories.some(
      (item) =>
        typeof item !== "string" ||
        !item.trim() ||
        item.trim().length > 100
    )
  ) {
    throw loanError(
      400,
      "Provide an accessories list with valid item names."
    );
  }

  return {
    condition: record.condition,
    notes: notes.trim(),
    accessories: record.accessories.map((item) => item.trim()),
  };
}

// Internal service: the calling API must authorize staff first.
// actorId must come from the authenticated user.

async function issueLoanDevice({
  agreementId,
  actorId,
  dueDate,
  handoverCondition,
}) {
  if (!mongoose.isObjectIdOrHexString(agreementId)) {
    throw loanError(400, "Invalid loan agreement ID.");
  }

  if (!mongoose.isObjectIdOrHexString(actorId)) {
    throw loanError(400, "Invalid issuing user ID.");
  }

  const parsedDueDate =
    typeof dueDate === "string" && dueDate.trim()
      ? new Date(dueDate)
      : null;

  if (!parsedDueDate || Number.isNaN(parsedDueDate.getTime())) {
    throw loanError(400, "Please provide a valid due date.");
  }

  const conditionRecord = normalizeConditionRecord(handoverCondition);

  await LoanDevice.init();
  await LoanRequest.init();
  await LoanAgreement.init();

  try {
    return await mongoose.connection.transaction(async (session) => {
      const issuingUserExists = await User.exists({
        _id: actorId,
      }).session(session);

      if (!issuingUserExists) {
        throw loanError(404, "Issuing user not found.");
      }

      const agreement = await LoanAgreement.findById(agreementId)
        .session(session);

      if (!agreement) {
        throw loanError(404, "Loan agreement not found.");
      }

      if (agreement.status !== "Reserved" || agreement.closedAt) {
        throw loanError(409, "Only reserved agreements can be issued.");
      }

      const approvedRequest = await LoanRequest.exists({
        _id: agreement.request,
        status: "Approved",
        loanAgreement: agreement._id,
        customer: agreement.customer,
        device: agreement.device,
      }).session(session);

      if (!approvedRequest) {
        throw loanError(
          409,
          "The agreement is not linked to a matching approved request."
        );
      }

      const issuedAt = new Date();

      if (parsedDueDate <= issuedAt) {
        throw loanError(400, "The due date must be after the issue time.");
      }

      const deviceUpdate = await LoanDevice.updateOne(
        {
          _id: agreement.device,
          status: "Reserved",
          activeLoan: agreement._id,
        },
        {
          $set: {
            status: "Issued",
          },
        },
        {
          session,
          runValidators: true,
        }
      );

      if (deviceUpdate.matchedCount !== 1) {
        throw loanError(
          409,
          "The device is not reserved for this agreement."
        );
      }

      agreement.status = "Issued";
      agreement.issuedBy = actorId;
      agreement.issuedAt = issuedAt;
      agreement.dueDate = parsedDueDate;
      agreement.handoverCondition = conditionRecord;

      await agreement.save({ session });

      return agreement.toObject();
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      throw loanError(400, "Please check the device issue details.");
    }

    throw error;
  }
}

module.exports = {
  issueLoanDevice,
  normalizeConditionRecord,
};