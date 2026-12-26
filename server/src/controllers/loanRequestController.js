const LoanDevice = require("../models/LoanDevice");
const LoanRequest = require("../models/LoanRequest");

const createLoanRequest = async (req, res, next) => {
  try {
    const {
      deviceId,
      contactName,
      contactPhone,
      notes = "",
    } = req.body || {};

    if (
      typeof deviceId !== "string" ||
      !/^[a-f0-9]{24}$/i.test(deviceId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid device.",
      });
    }

    if (
      typeof contactName !== "string" ||
      contactName.trim().length < 2 ||
      contactName.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Contact name must contain 2 to 100 characters.",
      });
    }

    if (
      typeof contactPhone !== "string" ||
      !/^\+?[0-9]{7,15}$/.test(contactPhone.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number.",
      });
    }

    if (typeof notes !== "string" || notes.trim().length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Notes must be text of up to 1000 characters.",
      });
    }

    const device = await LoanDevice.findById(deviceId);

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Device not found.",
      });
    }

    if (device.status !== "Available" || device.activeLoan) {
      return res.status(409).json({
        success: false,
        message: "This device is currently unavailable.",
      });
    }

    // Ensure the duplicate-request index exists before accepting requests.
    await LoanRequest.init();

    const request = await LoanRequest.create({
      customer: req.user._id,
      device: device._id,
      contactName: contactName.trim(),
      contactPhone: contactPhone.trim(),
      notes: notes.trim(),
      status: "Pending",
    });

    return res.status(201).json({
      success: true,
      message: "Loan request submitted. Approval is pending.",
      request,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "You already have a pending request for this device.",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Please check your loan request details.",
      });
    }

    return next(error);
  }
};

const listMyLoanRequests = async (req, res, next) => {
  try {
    const requests = await LoanRequest.find({
      customer: req.user._id,
    })
      .select("-__v")
      .populate("device", "deviceCode name category condition status")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createLoanRequest,
  listMyLoanRequests,
};