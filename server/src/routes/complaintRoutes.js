const express = require("express");
const multer = require("multer");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const { createComplaint, getComplaints, getComplaintById, updateComplaintReview, addCustomerResponse,
    resolveComplaint, applyBillingCorrection, getComplaintEvidence } = require("../controllers/complaintController");

const router = express.Router();

const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf",];

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 3,
    },
    fileFilter: (_req, file, callback) => {
        if (!allowedMimeTypes.includes(file.mimetype)) {
            return callback(
                new Error("Only JPEG, PNG, WebP and PDF evidence files are allowed.")
            );
        }

        callback(null, true);
    },
});

const handleComplaintUpload = (req, res, next) => {
    upload.array("evidence", 3)(req, res, (error) => {
        if (!error) {
            return next();
        }

        if (error instanceof multer.MulterError) {
            return res.status(400).json({
                success: false,
                message:
                    error.code === "LIMIT_FILE_SIZE"
                        ? "Each evidence file must be 5 MB or smaller."
                        : error.code === "LIMIT_FILE_COUNT"
                            ? "You can upload a maximum of 3 evidence files."
                            : "Invalid evidence upload.",
            });
        }

        return res.status(400).json({
            success: false,
            message: error.message || "Invalid evidence file.",
        });
    });
};

router.use(authenticateUser);

router.post("/", authorizeRoles("Customer"), handleComplaintUpload, createComplaint);
router.get("/", authorizeRoles("Customer", "Manager", "Admin"), getComplaints);
router.get("/:id", authorizeRoles("Customer", "Manager", "Admin"), getComplaintById);
router.patch("/:id/review", authorizeRoles("Manager", "Admin"), updateComplaintReview);
router.post("/:id/customer-response", authorizeRoles("Customer"), addCustomerResponse);
router.patch("/:id/resolution", authorizeRoles("Manager", "Admin"), resolveComplaint);
router.post("/:id/billing-correction", authorizeRoles("Manager", "Admin"), applyBillingCorrection);
router.get("/:id/evidence/:evidenceId", authorizeRoles("Customer", "Manager", "Admin"), getComplaintEvidence);

module.exports = router;