const CATEGORIES = ["Service Delay", "Agreed Work", "Invoice Charge",
    "Other"];

const STATUSES = ["Submitted", "Under Review", "Awaiting Customer",
    "Resolved", "Rejected",];

const STAFF_ROLES = ["Manager", "Admin"];

const isNonEmptyString = (value) =>
    typeof value === "string" && value.trim().length > 0;

const validateCreateComplaint = (data) => {
    const errors = {};

    if (!data.repairCase) {
        errors.repairCase = "A repair case is required.";
    }

    if (!CATEGORIES.includes(data.category)) {
        errors.category = "Select a valid complaint category.";
    }

    if (!isNonEmptyString(data.subject)) {
        errors.subject = "Complaint subject is required.";
    } else if (data.subject.trim().length < 5 || data.subject.trim().length > 150) {
        errors.subject = "Subject must contain between 5 and 150 characters.";
    }

    if (!isNonEmptyString(data.description)) {
        errors.description = "Complaint description is required.";
    } else if (data.description.trim().length < 10 ||
    data.description.trim().length > 5000) {
        errors.description = "Description must contain between 10 and 5000 characters.";
    }

    if (data.category === "Invoice Charge" && !data.invoice) {
        errors.invoice = "An invoice is required for an invoice charge complaint.";
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors,
    };
};

const validateReview = (data) => {
    const errors = {};

    if (data.status !== undefined &&
        !["Under Review", "Awaiting Customer"].includes(data.status)) {
        errors.status = "Invalid investigation status.";
    }

    if (data.findings !== undefined) {
        if (typeof data.findings !== "string" || data.findings.length > 8000) {
            errors.findings = "Investigation findings cannot exceed 8000 characters.";
        }
    }

    if (data.status === "Awaiting Customer") {
        if (!isNonEmptyString(data.customerMessage)) {
            errors.customerMessage = "Explain what information is required from the customer.";
        } else if (data.customerMessage.trim().length > 4000) {
            errors.customerMessage = "Customer message cannot exceed 4000 characters.";
        }
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors,
    };
};

const validateCustomerResponse = (data) => {
    const errors = {};

    if (!isNonEmptyString(data.message)) {
        errors.message = "Customer response is required.";
    } else if (data.message.trim().length > 4000) {
        errors.message = "Customer response cannot exceed 4000 characters.";
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors,
    };
};

const validateResolution = (data) => {
    const errors = {};

    if (!["Resolved", "Rejected"].includes(data.decision)) {
        errors.decision = "Decision must be Resolved or Rejected.";
    }

    if (!isNonEmptyString(data.response)) {
        errors.response = "A customer-facing resolution response is required.";
    } else if (data.response.trim().length > 4000) {
        errors.response = "Resolution response cannot exceed 4000 characters.";
    }

    if (data.findings !== undefined &&
        (typeof data.findings !== "string" || data.findings.length > 8000)) {
        errors.findings = "Investigation findings cannot exceed 8000 characters.";
    }

    if (data.correctiveAction !== undefined && (typeof data.correctiveAction !== "string" ||
        data.correctiveAction.length > 4000)) {
        errors.correctiveAction = "Corrective action cannot exceed 4000 characters.";
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors,
    };
};

const validateBillingCorrection = (data) => {
    const errors = {};

    if (!["Discount", "Additional Charge"].includes(data.adjustmentType)) {
        errors.adjustmentType = "Select Discount or Additional Charge.";
    }

    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !/^\d+(\.\d{1,2})?$/.test(String(data.amount))) {
        errors.amount = "Enter a valid positive amount with up to two decimal places.";
    }

    if (!isNonEmptyString(data.reason)) {
        errors.reason = "A reason for the billing correction is required.";
    } else if (data.reason.trim().length > 2000) {
        errors.reason = "Billing correction reason cannot exceed 2000 characters.";
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors,
    };
};

const canAccessComplaints = (role) =>
    role === "Customer" || STAFF_ROLES.includes(role);

const canManageComplaints = (role) =>
    STAFF_ROLES.includes(role);

module.exports = { CATEGORIES, STATUSES, STAFF_ROLES, validateCreateComplaint, validateReview,
    validateCustomerResponse, validateResolution, validateBillingCorrection, canAccessComplaints,
    canManageComplaints, };