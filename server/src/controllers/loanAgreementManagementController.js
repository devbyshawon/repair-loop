const LoanAgreement = require("../models/LoanAgreement");
const { issueLoanDevice } = require("../services/loanLifecycleService");
const { getLoanTiming, listOverdueLoans } = require("../services/loanOverdueService");
const { receiveLoanReturn } = require("../services/loanReturnService");
const { inspectLoanReturn } = require("../services/loanInspectionService");

const population = [
  { path: "customer", select: "fullName email phone" },
  { path: "device", select: "deviceCode name category status activeLoan condition conditionNotes accessories" },
  { path: "request", select: "contactName contactPhone notes" },
];

function handleAgreementError(error, res, next) {
  if ([400, 403, 404, 409].includes(error.statusCode)) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  return next(error);
}

const listManagedLoanAgreements = async (req, res, next) => {
  try {
    const status = req.query.status ?? "Reserved";
    const pageValue = req.query.page ?? "1";
    const limitValue = req.query.limit ?? "20";
    const statuses = [
      "Reserved", "Issued", "ReturnRequested", "AwaitingInspection",
      "Returned", "Cancelled", "Overdue", "All",
    ];
    if (typeof status !== "string" || !statuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid agreement status filter." });
    }
    if (typeof pageValue !== "string" || typeof limitValue !== "string" ||
        !/^[1-9][0-9]*$/.test(pageValue) || !/^[1-9][0-9]*$/.test(limitValue)) {
      return res.status(400).json({ success: false, message: "Page and limit must be positive whole numbers." });
    }
    const page = Number(pageValue);
    const limit = Number(limitValue);
    if (!Number.isSafeInteger(page) || page > 1000000 ||
        !Number.isSafeInteger(limit) || limit > 100) {
      return res.status(400).json({ success: false, message: "Invalid pagination settings." });
    }

    const currentTime = new Date();
    if (status === "Overdue") {
      const result = await listOverdueLoans({ asOf: currentTime, page, limit });
      const agreements = await LoanAgreement.populate(result.agreements, population);
      return res.status(200).json({
        success: true, page, limit, total: result.total,
        count: agreements.length, agreements,
      });
    }

    const filter = status === "All" ? {} : { status };
    const [records, total] = await Promise.all([
      LoanAgreement.find(filter)
        .select("-__v")
        .populate(population)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      LoanAgreement.countDocuments(filter),
    ]);
    const agreements = records.map((agreement) => ({
      ...agreement,
      ...getLoanTiming(agreement, currentTime),
    }));
    return res.status(200).json({
      success: true, page, limit, total, count: agreements.length, agreements,
    });
  } catch (error) {
    return handleAgreementError(error, res, next);
  }
};

const issueManagedLoanDevice = async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some((key) => !["dueDate", "handoverCondition"].includes(key))) {
      return res.status(400).json({
        success: false,
        message: "Only dueDate and handoverCondition may be supplied.",
      });
    }
    const agreement = await issueLoanDevice({
      agreementId: req.params.agreementId,
      actorId: req.user._id,
      dueDate: body.dueDate,
      handoverCondition: body.handoverCondition,
    });
    return res.status(200).json({
      success: true,
      message: "Loan device issued.",
      agreement: { ...agreement, ...getLoanTiming(agreement) },
    });
  } catch (error) {
    return handleAgreementError(error, res, next);
  }
};

const receiveManagedLoanReturn = async (req, res, next) => {
  try {
    const body = req.body;
    if (body !== undefined && (!body || typeof body !== "object" ||
        Array.isArray(body) || Object.keys(body).length !== 0)) {
      return res.status(400).json({
        success: false,
        message: "No receipt fields may be supplied. The user and receipt time are recorded automatically.",
      });
    }
    const agreement = await receiveLoanReturn({
      agreementId: req.params.agreementId,
      actorId: req.user._id,
    });
    return res.status(200).json({
      success: true,
      message: "Return received. Inspection is required before availability can be restored.",
      agreement: { ...agreement, ...getLoanTiming(agreement) },
    });
  } catch (error) {
    return handleAgreementError(error, res, next);
  }
};

const inspectManagedLoanReturn = async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some((key) => !["accepted", "returnCondition", "discrepancies"].includes(key))) {
      return res.status(400).json({
        success: false,
        message: "Only accepted, returnCondition and discrepancies may be supplied.",
      });
    }
    const agreement = await inspectLoanReturn({
      agreementId: req.params.agreementId,
      actorId: req.user._id,
      accepted: body.accepted,
      returnCondition: body.returnCondition,
      discrepancies: body.discrepancies,
    });
    return res.status(200).json({
      success: true,
      message: body.accepted
        ? "Return accepted and device availability restored."
        : "Inspection recorded. The return remains awaiting acceptance.",
      agreement: { ...agreement, ...getLoanTiming(agreement) },
    });
  } catch (error) {
    return handleAgreementError(error, res, next);
  }
};

module.exports = {
  listManagedLoanAgreements,
  issueManagedLoanDevice,
  receiveManagedLoanReturn,
  inspectManagedLoanReturn,
};
