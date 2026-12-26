const LoanRequest = require("../models/LoanRequest");
const {
  approveLoanRequest,
  rejectLoanRequest,
} = require("../services/loanApprovalService");

function handleReviewError(error, res, next) {
  if ([400, 403, 404, 409].includes(error.statusCode)) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }
  return next(error);
}

function hasOnlyFields(body, fields) {
  return body && typeof body === "object" && !Array.isArray(body) &&
    Object.keys(body).every((field) => fields.includes(field));
}

const listManagedLoanRequests = async (req, res, next) => {
  try {
    const status = req.query.status ?? "Pending";
    const pageValue = req.query.page ?? "1";
    const limitValue = req.query.limit ?? "20";
    const statuses = ["Pending", "Approved", "Rejected", "Cancelled", "All"];

    if (typeof status !== "string" || !statuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid request status filter." });
    }
    if (
      typeof pageValue !== "string" || typeof limitValue !== "string" ||
      !/^[1-9][0-9]*$/.test(pageValue) || !/^[1-9][0-9]*$/.test(limitValue)
    ) {
      return res.status(400).json({ success: false, message: "Page and limit must be positive whole numbers." });
    }
    const page = Number(pageValue);
    const limit = Number(limitValue);
    if (!Number.isSafeInteger(page) || page > 1000000 ||
        !Number.isSafeInteger(limit) || limit > 100) {
      return res.status(400).json({ success: false, message: "Invalid pagination settings." });
    }

    const filter = status === "All" ? {} : { status };
    const [requests, total] = await Promise.all([
      LoanRequest.find(filter)
        .select("-__v")
        .populate("customer", "fullName email")
        .populate("device", "deviceCode name category status activeLoan")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      LoanRequest.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true, page, limit, total, count: requests.length, requests,
    });
  } catch (error) {
    return next(error);
  }
};

const approveManagedLoanRequest = async (req, res, next) => {
  try {
    if (!hasOnlyFields(req.body, ["lendingTerms"])) {
      return res.status(400).json({ success: false, message: "Only lendingTerms may be supplied." });
    }
    const agreement = await approveLoanRequest({
      requestId: req.params.requestId,
      actorId: req.user._id,
      lendingTerms: req.body.lendingTerms,
    });
    return res.status(200).json({
      success: true,
      message: "Loan request approved and device reserved.",
      agreement,
    });
  } catch (error) {
    return handleReviewError(error, res, next);
  }
};

const rejectManagedLoanRequest = async (req, res, next) => {
  try {
    if (!hasOnlyFields(req.body, ["reason"])) {
      return res.status(400).json({ success: false, message: "Only a rejection reason may be supplied." });
    }
    const request = await rejectLoanRequest({
      requestId: req.params.requestId,
      actorId: req.user._id,
      reason: req.body.reason,
    });
    return res.status(200).json({
      success: true,
      message: "Loan request rejected.",
      request,
    });
  } catch (error) {
    return handleReviewError(error, res, next);
  }
};

module.exports = {
  listManagedLoanRequests,
  approveManagedLoanRequest,
  rejectManagedLoanRequest,
};
