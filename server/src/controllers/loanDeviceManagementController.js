const LoanDevice = require("../models/LoanDevice");

const {
  createLoanDevice,
  updateLoanDevice,
} = require("../services/loanDeviceManagementService");

function handlePoolError(error, res, next) {
  if ([400, 403, 404, 409].includes(error.statusCode)) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  return next(error);
}

const listManagedLoanDevices = async (req, res, next) => {
  try {
    const devices = await LoanDevice.find({})
      .select("-__v")
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: devices.length,
      devices,
    });
  } catch (error) {
    return next(error);
  }
};

const createManagedLoanDevice = async (req, res, next) => {
  try {
    const device = await createLoanDevice({
      actorId: req.user._id,
      details: req.body,
    });

    return res.status(201).json({
      success: true,
      message: "Loan device added.",
      device,
    });
  } catch (error) {
    return handlePoolError(error, res, next);
  }
};

const updateManagedLoanDevice = async (req, res, next) => {
  try {
    const device = await updateLoanDevice({
      deviceId: req.params.deviceId,
      actorId: req.user._id,
      changes: req.body,
    });

    return res.status(200).json({
      success: true,
      message: "Loan device updated.",
      device,
    });
  } catch (error) {
    return handlePoolError(error, res, next);
  }
};

module.exports = {
  listManagedLoanDevices,
  createManagedLoanDevice,
  updateManagedLoanDevice,
};