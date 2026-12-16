const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const controller = require("../controllers/supplierClaimController");

const router = express.Router();

const canView = authorizeRoles(
    "Inventory Officer",
    "Manager",
    "Admin"
);

const canManage = authorizeRoles(
    "Inventory Officer",
    "Admin"
);

const canReview = authorizeRoles(
    "Manager",
    "Admin"
);

router.use(authenticateUser);

router.get("/session", canView, (req, res) => {
    const role = req.user.role;
    const canManageClaims =
        role === "Inventory Officer" || role === "Admin";
    const canReviewClaims =
        role === "Manager" || role === "Admin";

    res.json({
        success: true,
        user: {
            id: req.user._id,
            fullName: req.user.fullName,
            role,
        },
        permissions: {
            canManageClaims,
            canReviewClaims,
        },
    });
});

// Static paths must come before /:id.
router.get("/receipts", canView, controller.listClaimReceipts);

router.get("/", canView, controller.listClaims);
router.post("/", canManage, controller.createClaim);

router.get("/:id/history", canView, controller.getClaimHistory);
router.post("/:id/submit", canManage, controller.submitClaim);
router.post("/:id/responses", canManage, controller.recordResponse);
router.post("/:id/decision", canReview, controller.decideClaim);
router.post("/:id/returns", canManage, controller.recordReturn);
router.post("/:id/replacements", canManage, controller.recordReplacement);
router.post("/:id/credits", canReview, controller.recordCredit);
router.post("/:id/close", canReview, controller.closeClaim);
router.get("/:id", canView, controller.getClaim);

module.exports = router;