const LoanDevice = require("../models/LoanDevice");

const listLoanDevices = async (req, res, next) => {
  try {
    const { category, status, search } = req.query;
    const filter = {};

    const categories = ["Smartphone", "Laptop", "Tablet", "Other"];
    const statuses = [
      "Available",
      "Reserved",
      "Issued",
      "AwaitingInspection",
      "Unavailable",
    ];

    if (category !== undefined) {
      if (!categories.includes(category)) {
        return res.status(400).json({
          success: false,
          message: "Invalid device category.",
        });
      }

      filter.category = category;
    }

    if (status !== undefined) {
      if (!statuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid device status.",
        });
      }

      filter.status = status;
    }

    if (search !== undefined) {
      if (typeof search !== "string" || search.length > 100) {
        return res.status(400).json({
          success: false,
          message: "Search must be text of up to 100 characters.",
        });
      }

      const escapedSearch = search.trim().replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );

      if (escapedSearch) {
        filter.$or = ["name", "brand", "model", "deviceCode"].map(
          (field) => ({
            [field]: { $regex: escapedSearch, $options: "i" },
          })
        );
      }
    }

    const devices = await LoanDevice.find(filter)
      .select("-activeLoan -__v")
      .sort({ deviceCode: 1 })
      .lean();

    res.status(200).json({
      success: true,
      count: devices.length,
      devices,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { listLoanDevices };
