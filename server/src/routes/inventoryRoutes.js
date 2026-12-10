const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const {
    listParts,
    createPart,
    getPart,
    updatePart,
    getStockHistory,
    recordDamage,
    requestStockAdjustment,
    reviewAdjustment,
    listStockAdjustments,
} = require("../controllers/inventoryController");

const router = express.Router();

const canView = authorizeRoles(
    "Inventory Officer",
    "Manager",
    "Admin"
);

const canManageStock = authorizeRoles(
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

    res.status(200).json({
        success: true,
        user: {
            _id: req.user._id,
            fullName: req.user.fullName,
            role,
        },
        permissions: {
            canManageStock:
                role === "Inventory Officer" || role === "Admin",
            canReviewAdjustments:
                role === "Manager" || role === "Admin",
        },
    });
});

router.get(
    "/adjustments",
    canView,
    listStockAdjustments
);

router.patch(
    "/adjustments/:adjustmentId/review",
    canReview,
    reviewAdjustment
);

router.get("/", canView, listParts);

router.post("/", canManageStock, createPart);

router.get("/:id/history", canView, getStockHistory);

router.post("/:id/damage", canManageStock, recordDamage);

router.post(
    "/:id/adjustments",
    canManageStock,
    requestStockAdjustment
);

router.get("/:id", canView, getPart);

router.patch("/:id", canManageStock, updatePart);

module.exports = router;