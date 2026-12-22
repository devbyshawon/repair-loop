const complaintService = require("../services/complaintService");
const complaintBillingService = require("../services/complaintBillingService");

const sendError = (res, error) => {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
        message:
            statusCode === 500
                ? "An unexpected error occurred while processing the complaint."
                : error.message,
        ...(error.errors && { errors: error.errors }),
    });
};

const createComplaint = async (req, res) => {
    try {
        let data = req.body;

        // Multipart requests send complaint fields as JSON.
        if (typeof req.body.complaint === "string") {
            try {
                data = JSON.parse(req.body.complaint);
            } catch {
                return res.status(400).json({
                    message: "Invalid complaint information.",
                });
            }
        }

        const complaint = await complaintService.createComplaint(
            data,
            req.user,
            req.files || []
        );

        return res.status(201).json({
            message: "Complaint submitted successfully.",
            complaint,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const getComplaints = async (req, res) => {
    try {
        const complaints = await complaintService.getComplaints(
            req.user,
            {
                status: req.query.status,
                category: req.query.category,
            }
        );

        return res.status(200).json({
            count: complaints.length,
            complaints,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const getComplaintById = async (req, res) => {
    try {
        const complaint = await complaintService.getComplaintById(
            req.params.id,
            req.user
        );

        return res.status(200).json({ complaint });
    } catch (error) {
        return sendError(res, error);
    }
};

const updateComplaintReview = async (req, res) => {
    try {
        const complaint = await complaintService.updateComplaintReview(
            req.params.id,
            req.body,
            req.user
        );

        return res.status(200).json({
            message: "Complaint investigation updated successfully.",
            complaint,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const addCustomerResponse = async (req, res) => {
    try {
        const complaint = await complaintService.addCustomerResponse(
            req.params.id,
            req.body,
            req.user
        );

        return res.status(200).json({
            message: "Customer response submitted successfully.",
            complaint,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const resolveComplaint = async (req, res) => {
    try {
        const complaint = await complaintService.resolveComplaint(
            req.params.id,
            req.body,
            req.user
        );

        return res.status(200).json({
            message: "Complaint decision recorded successfully.",
            complaint,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const applyBillingCorrection = async (req, res) => {
    try {
        const result =
            await complaintBillingService.applyBillingCorrection(
                req.params.id,
                req.body,
                req.user
            );

        return res.status(200).json({
            message: "Billing correction applied successfully.",
            complaint: result.complaint,
            invoice: result.invoice,
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const getComplaintEvidence = async (req, res) => {
    try {
        const evidence = await complaintService.getComplaintEvidence(
            req.params.id,
            req.params.evidenceId,
            req.user
        );

        res.set({
            "Content-Type": evidence.mimeType,
            "Content-Length": evidence.size,
            "Content-Disposition": 'inline; filename="complaint-evidence"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        });

        return res.status(200).send(evidence.data);
    } catch (error) {
        return sendError(res, error);
    }
};

module.exports = { createComplaint, getComplaints, getComplaintById, updateComplaintReview,
    addCustomerResponse, resolveComplaint, applyBillingCorrection, getComplaintEvidence, }