const LoanAgreement = require("../models/LoanAgreement");

const {
  requestLoanReturn,
} = require("../services/loanReturnService");

const {
  getLoanTiming,
} = require("../services/loanOverdueService");

const listMyLoanAgreements = async (req, res, next) => {
  try {
    const pageValue = req.query.page ?? "1";
    const limitValue = req.query.limit ?? "20";

    if (
      typeof pageValue !== "string" ||
      typeof limitValue !== "string" ||
      !/^[1-9][0-9]*$/.test(pageValue) ||
      !/^[1-9][0-9]*$/.test(limitValue)
    ) {
      return res.status(400).json({
        success: false,
        message: "Page and limit must be positive whole numbers.",
      });
    }

    const page = Number(pageValue);
    const limit = Number(limitValue);

    if (
      !Number.isSafeInteger(page) ||
      page > 1000000 ||
      !Number.isSafeInteger(limit) ||
      limit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination settings.",
      });
    }

    // Always use the authenticated customer's ID.
    const filter = {
      customer: req.user._id,
    };

    const currentTime = new Date();

    const [agreements, total] = await Promise.all([
      LoanAgreement.find(filter)
        .select("-__v")
        .populate("device", "deviceCode name category")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      LoanAgreement.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      page,
      limit,
      total,
      count: agreements.length,
      agreements: agreements.map((agreement) => ({
        ...agreement,
        ...getLoanTiming(agreement, currentTime),
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const requestMyLoanReturn = async (req, res, next) => {
  try {
    const agreement = await requestLoanReturn({
      agreementId: req.params.agreementId,
      customerId: req.user._id,
    });

    return res.status(200).json({
      success: true,
      message: "Return requested. The device must be received at the centre.",
      agreement: {
        ...agreement,
        ...getLoanTiming(agreement),
      },
    });
  } catch (error) {
    if ([400, 403, 404, 409].includes(error.statusCode)) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    return next(error);
  }
};

module.exports = {
  listMyLoanAgreements,
  requestMyLoanReturn,
};