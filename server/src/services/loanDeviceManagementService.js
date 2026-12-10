const mongoose = require("mongoose");

const LoanDevice = require("../models/LoanDevice");
const User = require("../models/User");

function loanError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

const textFields = {
  deviceCode: ["Device code", 40],
  name: ["Device name", 120],
  category: ["Category", 20],
  brand: ["Brand", 80],
  model: ["Model", 100],
  condition: ["Condition", 20],
  conditionNotes: ["Condition notes", 2000],
  status: ["Availability", 30],
};

function normalizeDeviceDetails(input, creating) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw loanError(400, "Device details must be an object.");
  }

  const allowedFields = [...Object.keys(textFields), "accessories"];

  if (Object.keys(input).some((field) => !allowedFields.includes(field))) {
    throw loanError(400, "Only supported device details can be supplied.");
  }

  const source = creating
    ? {
        condition: "Good",
        conditionNotes: "",
        accessories: [],
        status: "Available",
        ...input,
      }
    : input;

  const normalized = {};

  for (const [field, [label, maximum]] of Object.entries(textFields)) {
    if (!Object.prototype.hasOwnProperty.call(source, field)) {
      continue;
    }

    if (typeof source[field] !== "string") {
      throw loanError(400, `${label} must be text.`);
    }

    let value = source[field].trim();

    if (field === "deviceCode") {
      value = value.toUpperCase();
    }

    if (
      value.length > maximum ||
      (field !== "conditionNotes" && value.length === 0)
    ) {
      throw loanError(
        400,
        `${label} must contain ${
          field === "conditionNotes" ? "0" : "1"
        } to ${maximum} characters.`
      );
    }

    normalized[field] = value;
  }

  if (creating) {
    const requiredFields = [
      "deviceCode",
      "name",
      "category",
      "brand",
      "model",
    ];

    for (const field of requiredFields) {
      if (!normalized[field]) {
        throw loanError(400, `${textFields[field][0]} is required.`);
      }
    }
  }

  if (
    normalized.category !== undefined &&
    !["Smartphone", "Laptop", "Tablet", "Other"].includes(
      normalized.category
    )
  ) {
    throw loanError(400, "Invalid device category.");
  }

  if (
    normalized.condition !== undefined &&
    !["Excellent", "Good", "Fair"].includes(normalized.condition)
  ) {
    throw loanError(400, "Invalid device condition.");
  }

  // Loan-related statuses are controlled by the lifecycle services.
  if (
    normalized.status !== undefined &&
    !["Available", "Unavailable"].includes(normalized.status)
  ) {
    throw loanError(
      400,
      "Manual availability must be Available or Unavailable."
    );
  }

  if (Object.prototype.hasOwnProperty.call(source, "accessories")) {
    if (
      !Array.isArray(source.accessories) ||
      source.accessories.length > 50 ||
      source.accessories.some(
        (item) =>
          typeof item !== "string" ||
          !item.trim() ||
          item.trim().length > 100
      )
    ) {
      throw loanError(400, "Provide an accessories list with valid item names.");
    }

    normalized.accessories = source.accessories.map(
      (item) => item.trim()
    );
  }

  if (Object.keys(normalized).length === 0) {
    throw loanError(400, "Provide at least one device detail to update.");
  }

  return normalized;
}

async function checkActor(actorId) {
  if (!mongoose.isObjectIdOrHexString(actorId)) {
    throw loanError(400, "Invalid staff user ID.");
  }

  if (!(await User.exists({ _id: actorId }))) {
    throw loanError(404, "Staff user not found.");
  }
}

function handleWriteError(error) {
  if (error.code === 11000) {
    throw loanError(409, "This device code already exists.");
  }

  if (error.name === "ValidationError") {
    throw loanError(400, "Please check the device details.");
  }

  throw error;
}

// Internal services: the calling API must authorize staff first.
// actorId must come from the authenticated user.

async function createLoanDevice({ actorId, details }) {
  await checkActor(actorId);

  const normalized = normalizeDeviceDetails(details, true);

  await LoanDevice.init();

  try {
    const device = await LoanDevice.create({
      ...normalized,
      activeLoan: null,
    });

    return device.toObject();
  } catch (error) {
    return handleWriteError(error);
  }
}

async function updateLoanDevice({ deviceId, actorId, changes }) {
  if (!mongoose.isObjectIdOrHexString(deviceId)) {
    throw loanError(400, "Invalid device ID.");
  }

  await checkActor(actorId);

  const normalized = normalizeDeviceDetails(changes, false);

  await LoanDevice.init();

  try {
    const device = await LoanDevice.findOneAndUpdate(
      {
        _id: deviceId,
        status: { $in: ["Available", "Unavailable"] },
        activeLoan: null,
      },
      {
        $set: normalized,
      },
      {
        returnDocument: "after",
        runValidators: true,
      }
    );

    if (!device) {
      const exists = await LoanDevice.exists({ _id: deviceId });

      if (!exists) {
        throw loanError(404, "Loan device not found.");
      }

      throw loanError(
        409,
        "Devices in an active loan cannot be edited through pool management."
      );
    }

    return device.toObject();
  } catch (error) {
    return handleWriteError(error);
  }
}

module.exports = {
  createLoanDevice,
  updateLoanDevice,
};