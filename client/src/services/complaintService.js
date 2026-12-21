import { caseRequest as api } from "./intakeService";

const BASE_PATH = "/complaints";

export async function getComplaints(filters = {}) {
    const params = new URLSearchParams();

    if (filters.status) {
        params.set("status", filters.status);
    }

    if (filters.category) {
        params.set("category", filters.category);
    }

    const query = params.toString();
    return api(`${BASE_PATH}${query ? `?${query}` : ""}`);
}

export async function getComplaintById(complaintId) {
    if (!complaintId) {
        throw new Error("Complaint ID is required.");
    }

    return api(`${BASE_PATH}/${encodeURIComponent(complaintId)}`);
}

export async function createComplaint(complaint, evidenceFiles = []) {
    if (!complaint || typeof complaint !== "object") {
        throw new Error("Complaint information is required.");
    }

    const formData = new FormData();
    formData.append("complaint", JSON.stringify(complaint));

    evidenceFiles.forEach((file) => {
        formData.append("evidence", file);
    });

    return api(BASE_PATH, {
        method: "POST",
        body: formData,
    });
}

export async function updateComplaintReview(complaintId, reviewData) {
    if (!complaintId) {
        throw new Error("Complaint ID is required.");
    }

    return api(`${BASE_PATH}/${encodeURIComponent(complaintId)}/review`, {
        method: "PATCH",
        body: reviewData,
    });
}

export async function submitCustomerResponse(complaintId, message) {
    if (!complaintId) {
        throw new Error("Complaint ID is required.");
    }

    return api(
        `${BASE_PATH}/${encodeURIComponent(complaintId)}/customer-response`,
        {
            method: "POST",
            body: { message },
        }
    );
}

export async function resolveComplaint(complaintId, resolutionData) {
    if (!complaintId) {
        throw new Error("Complaint ID is required.");
    }

    return api(`${BASE_PATH}/${encodeURIComponent(complaintId)}/resolution`, {
        method: "PATCH",
        body: resolutionData,
    });
}

export async function applyBillingCorrection(complaintId, correctionData) {
    if (!complaintId) {
        throw new Error("Complaint ID is required.");
    }

    return api(
        `${BASE_PATH}/${encodeURIComponent(complaintId)}/billing-correction`,
        {
            method: "POST",
            body: correctionData,
        }
    );
}

export async function getComplaintEvidence(complaintId, evidenceId) {
    if (!complaintId || !evidenceId) {
        throw new Error("Complaint ID and evidence ID are required.");
    }

    return api(
        `${BASE_PATH}/${encodeURIComponent(complaintId)}/evidence/${encodeURIComponent(evidenceId)}`,
        {
            responseType: "blob",
        }
    );
}