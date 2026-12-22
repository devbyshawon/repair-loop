
const mongoose = require("mongoose");
const ServiceComplaint = require("../models/ServiceComplaint");
const Invoice = require("../models/Invoice");

const BillingCorrectionError = class extends Error {
    constructor(statusCode, message) {
        super(message);
        this.name = "BillingCorrectionError";
        this.statusCode = statusCode;
    }
};

const parseAmountToPaisa = (value) => {
    const amount = String(value ?? "").trim();
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
        throw new BillingCorrectionError(
            400,
            "Enter a valid amount with no more than two decimal places."
        );
    }

    const [whole, fraction = ""] = amount.split(".");
    const paisa = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (!Number.isSafeInteger(paisa) || paisa <= 0) {
        throw new BillingCorrectionError(
            400,
            "Correction amount must be a positive valid BDT amount."
        );
    }
    return paisa;
};

const applyBillingCorrection = async (complaintId, data, user) => {
    if (!user || !["Manager", "Admin"].includes(user.role)) {
        throw new BillingCorrectionError(
            403,
            "Only Managers and Admins can apply billing corrections."
        );
    }

    if (!mongoose.isValidObjectId(complaintId)) {
        throw new BillingCorrectionError(400, "Invalid complaint ID.");
    }

    if (!["Discount", "Additional Charge"].includes(data.adjustmentType)) {
        throw new BillingCorrectionError(400, "Invalid adjustment type.");
    }

    const reason = typeof data.reason === "string" ? data.reason.trim() : "";
    if (!reason || reason.length > 2000) {
        throw new BillingCorrectionError(
            400,
            "A correction reason is required and cannot exceed 2000 characters."
        );
    }

    const amountPaisa = parseAmountToPaisa(data.amount);
    const session = await mongoose.startSession();

    let result;
    try {
        await session.withTransaction(async () => {
            const complaint = await ServiceComplaint.findById(complaintId).session(session);
            if (!complaint) {
                throw new BillingCorrectionError(404, "Complaint not found.");
            }

            if (complaint.status !== "Resolved" || complaint.resolution?.decision !== "Resolved") {
                throw new BillingCorrectionError(
                    400,
                    "Billing corrections are allowed only after a complaint is resolved."
                );
            }

            if (complaint.category !== "Invoice Charge" || !complaint.invoice) {
                throw new BillingCorrectionError(
                    400,
                    "This complaint is not linked to an invoice charge."
                );
            }

            if (complaint.billingCorrection?.approved) {
                throw new BillingCorrectionError(
                    409,
                    "A billing correction has already been applied to this complaint."
                );
            }

            const invoice = await Invoice.findOne({
                _id: complaint.invoice,
                repairCase: complaint.repairCase,
                customer: complaint.customer,
            }).session(session);

            if (!invoice) {
                throw new BillingCorrectionError(
                    404,
                    "The associated invoice could not be found."
                );
            }

            if (["Paid", "Void"].includes(invoice.status)) {
                throw new BillingCorrectionError(
                    400,
                    "Billing corrections cannot be applied to paid or void invoices."
                );
            }

            const duplicateCorrection = invoice.adjustments.some(
                (adjustment) =>
                    adjustment.complaint &&
                    String(adjustment.complaint) === String(complaint._id)
            );

            if (duplicateCorrection) {
                throw new BillingCorrectionError(
                    409,
                    "A correction for this complaint already exists on the invoice."
                );
            }

            let newTotal = invoice.totalAmountPaisa;
            if (data.adjustmentType === "Discount") {
                newTotal -= amountPaisa;
                if (newTotal < invoice.paidAmountPaisa) {
                    throw new BillingCorrectionError(
                        400,
                        "The discount cannot reduce the invoice below the amount already paid."
                    );
                }
            } else {
                newTotal += amountPaisa;
            }

            if (!Number.isSafeInteger(newTotal) || newTotal < 0) {
                throw new BillingCorrectionError(
                    400,
                    "The corrected invoice total is outside the supported amount range."
                );
            }

            const approvedAt = new Date();
            invoice.adjustments.push({
                adjustmentType: data.adjustmentType,
                amountPaisa,
                reason,
                approvedBy: user._id,
                approvedAt,
                complaint: complaint._id,
            });

            invoice.totalAmountPaisa = newTotal;
            invoice.outstandingAmountPaisa = newTotal - invoice.paidAmountPaisa;

            invoice.status = invoice.outstandingAmountPaisa === 0
                ? "Paid"
                : invoice.paidAmountPaisa > 0 ? "Partially Paid" : "Issued";

            await invoice.save({ session });

            complaint.billingCorrection.approved = true;
            complaint.billingCorrection.adjustmentType = data.adjustmentType;
            complaint.billingCorrection.amountPaisa = amountPaisa;
            complaint.billingCorrection.reason = reason;
            complaint.billingCorrection.approvedBy = user._id;
            complaint.billingCorrection.approvedAt = approvedAt;

            complaint.activity.push({
                action: "Billing Correction Applied",
                note: `${data.adjustmentType} of BDT ${(amountPaisa / 100).toFixed(2)} applied to invoice ${invoice.invoiceNumber}. Reason: ${reason}`,
                actor: user._id,
                actorName: user.fullName,
                actorRole: user.role,
                createdAt: approvedAt,
            });

            await complaint.save({ session });
            result = { complaint, invoice };
        });
        return result;
    } finally {
        await session.endSession();
    }
};

module.exports = { applyBillingCorrection, BillingCorrectionError, };