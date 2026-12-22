const mongoose = require("mongoose");

const ServiceComplaint = require("../models/ServiceComplaint");
const RepairCase = require("../models/RepairCase");
const Invoice = require("../models/Invoice");

const { validateCreateComplaint, validateReview, validateCustomerResponse, validateResolution,
    canAccessComplaints, canManageComplaints, } = require("../utils/complaintValidation");

class ComplaintError extends Error {
    constructor(message, statusCode = 400, errors = null) {
        super(message);
        this.name = "ComplaintError";
        this.statusCode = statusCode;
        this.errors = errors;
    }
}

const failValidation = (validation) => {
    if (!validation.valid) {
        throw new ComplaintError(
            "Please correct the complaint information.",
            400,
            validation.errors
        );
    }
};

const ensureObjectId = (id, label = "complaint ID") => {
    if (!mongoose.isValidObjectId(id)) {
        throw new ComplaintError(`Invalid ${label}.`, 400);
    }
};

const ensureCustomerOrStaff = (user) => {
    if (!canAccessComplaints(user.role)) {
        throw new ComplaintError(
            "You are not authorized to access complaints.",
            403
        );
    }
};

const ensureManagerOrAdmin = (user) => {
    if (!canManageComplaints(user.role)) {
        throw new ComplaintError(
            "Only Managers and Admins can manage complaints.",
            403
        );
    }
};

const getComplaintFilter = (user) => {
    ensureCustomerOrStaff(user);

    return user.role === "Customer"
        ? { customer: user._id }
        : {};
};

const getActorDetails = (user) => ({
    actor: user._id,
    actorName: user.fullName || user.name || user.email,
    actorRole: user.role,
});

const addActivity = (complaint, action, note, user) => {
    complaint.activity.push({
        action,
        note,
        ...getActorDetails(user),
    });
};

const getComplaintByIdForUser = async (id, user) => {
    ensureObjectId(id);
    const filter = getComplaintFilter(user);

    const complaint = await ServiceComplaint.findOne({
        _id: id,
        ...filter,
    }).select("-evidence.data");

    if (!complaint) {
        throw new ComplaintError("Complaint not found.", 404);
    }

    return complaint;
};

const createComplaint = async (data, user, files = []) => {
    if (user.role !== "Customer") {
        throw new ComplaintError("Only customers can submit complaints.", 403);
    }

    failValidation(validateCreateComplaint(data));

    ensureObjectId(data.repairCase, "repair case ID");

    const caseRecord = await RepairCase.findById(data.repairCase);
    if (!caseRecord) {
        throw new ComplaintError("Repair case not found.", 404);
    }

    if (String(caseRecord.customerUser) !== String(user._id)) {
        throw new ComplaintError(
            "You can only complain about your own repair cases.",
            403
        );
    }

    let invoiceRecord = null;
    if (data.invoice) {
        ensureObjectId(data.invoice, "invoice ID");
        invoiceRecord = await Invoice.findOne({
            _id: data.invoice,
            repairCase: caseRecord._id,
            customer: user._id,
        });

        if (!invoiceRecord) {
            throw new ComplaintError(
                "The invoice must belong to your selected repair case.",
                400
            );
        }
    }

    if (data.category === "Invoice Charge" && !invoiceRecord) {
        throw new ComplaintError(
            "An invoice is required for an invoice charge complaint.",
            400
        );
    }

    if (files.length > 3) {
        throw new ComplaintError(
            "You can upload a maximum of 3 evidence files.",
            400
        );
    }

    const evidence = files.map((file) => ({
        filename: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        data: file.buffer,
        uploadedBy: user._id,
    }));

    const complaint = new ServiceComplaint({
        customer: user._id,
        repairCase: caseRecord._id,
        invoice: invoiceRecord?._id || null,
        category: data.category,
        subject: data.subject.trim(),
        description: data.description.trim(),
        evidence,
    });

    addActivity(complaint, "Complaint Submitted", "Complaint submitted by customer.", user);

    await complaint.save();
    return complaint;
};

const getComplaints = async (user, filters = {}) => {
    const scope = getComplaintFilter(user);
    const query = { ...scope };

    if (filters.status) {
        query.status = filters.status;
    }

    if (filters.category) {
        query.category = filters.category;
    }

    const complaints = await ServiceComplaint.find(query).select("-evidence.data")
    .populate("repairCase", "caseNumber status customer device")
    .populate("invoice", "invoiceNumber totalAmountPaisa paidAmountPaisa outstandingAmountPaisa status")
    .sort({ createdAt: -1 });

    return complaints.map((complaint) => {
        const result = complaint.toObject();
        if (user.role === "Customer" && result.resolution) {
            delete result.resolution.findings;
        }
        return result;
    });
};

const getComplaintById = async (id, user) => {
    const complaint = await getComplaintByIdForUser(id, user);
    await complaint.populate([
        {
            path: "repairCase",
            select: "caseNumber status customer device",
        },
        {
            path: "invoice",
            select: "invoiceNumber totalAmountPaisa paidAmountPaisa outstandingAmountPaisa status",
        },
        {
            path: "activity.actor",
            select: "fullName email role",
        },
        {
            path: "resolution.resolvedBy",
            select: "fullName email",
        },
    ]);

    const result = complaint.toObject();
    if (user.role === "Customer") {
        if (result.resolution) {
            delete result.resolution.findings;
        }
    }

    return result;
};

const updateComplaintReview = async (id, data, user) => {
    ensureManagerOrAdmin(user);
    ensureObjectId(id);

    failValidation(validateReview(data));

    const complaint = await ServiceComplaint.findById(id);
    if (!complaint) {
        throw new ComplaintError("Complaint not found.", 404);
    }

    if (!["Submitted", "Under Review"].includes(complaint.status)) {
        throw new ComplaintError(
            "This complaint cannot be updated at its current status.",
            400
        );
    }

    const previousStatus = complaint.status;
    const nextStatus = data.status || "Under Review";

    complaint.status = nextStatus;

    if (data.findings !== undefined) {
        complaint.resolution.findings = data.findings.trim();
    }

    if (nextStatus === "Awaiting Customer") {
        addActivity(
            complaint,
            "Information Requested",
            data.customerMessage.trim(),
            user
        );
    } else if (previousStatus === "Submitted") {
        addActivity(
            complaint,
            "Investigation Started",
            data.findings?.trim() || "Investigation started.",
            user
        );
    } else {
        addActivity(
            complaint,
            "Investigation Updated",
            data.findings?.trim() || "Investigation updated.",
            user
        );
    }

    await complaint.save();

    return complaint;
};

const addCustomerResponse = async (id, data, user) => {
    if (user.role !== "Customer") {
        throw new ComplaintError(
            "Only the customer can submit a customer response.",
            403
        );
    }

    ensureObjectId(id);
    failValidation(validateCustomerResponse(data));

    const complaint = await ServiceComplaint.findOne({ _id: id, customer: user._id, });
    if (!complaint) {
        throw new ComplaintError("Complaint not found.", 404);
    }

    if (complaint.status !== "Awaiting Customer") {
        throw new ComplaintError(
            "This complaint is not awaiting a customer response.",
            400
        );
    }

    complaint.status = "Under Review";

    addActivity(complaint, "Customer Response", data.message.trim(), user);
    await complaint.save();
    return complaint;
};

const resolveComplaint = async (id, data, user) => {
    ensureManagerOrAdmin(user);
    ensureObjectId(id);

    failValidation(validateResolution(data));

    const complaint = await ServiceComplaint.findById(id);
    if (!complaint) {
        throw new ComplaintError("Complaint not found.", 404);
    }

    if (!["Under Review", "Awaiting Customer"].includes(complaint.status)) {
        throw new ComplaintError(
            "Only complaints under investigation can be resolved.",
            400
        );
    }

    complaint.status = data.decision;
    complaint.resolution.findings = data.findings?.trim() || complaint.resolution.findings || "";
    complaint.resolution.decision = data.decision;
    complaint.resolution.correctiveAction = data.correctiveAction?.trim() || "";
    complaint.resolution.resolvedBy = user._id;
    complaint.resolution.resolvedAt = new Date();

    addActivity(complaint, data.decision === "Resolved" ? "Complaint Resolved" : "Complaint Rejected",
        data.response.trim(), user);

    await complaint.save();
    return complaint;
};

const getComplaintEvidence = async (complaintId, evidenceId, user) => {
    ensureObjectId(complaintId, "complaint");
    ensureObjectId(evidenceId, "evidence");

    ensureCustomerOrStaff(user);

    const filter = { _id: complaintId };
    if (user.role === "Customer") {
        filter.customer = user._id;
    }

    const complaint = await ServiceComplaint.findOne(filter)
        .select("+evidence.data");
    if (!complaint) {
        throw new ComplaintError("Complaint not found.", 404);
    }

    const evidence = complaint.evidence.id(evidenceId);
    if (!evidence) {
        throw new ComplaintError("Evidence file not found.", 404);
    }

    return evidence;
};

module.exports = { ComplaintError, createComplaint, getComplaints, getComplaintById,
    updateComplaintReview, addCustomerResponse, resolveComplaint, getComplaintEvidence };