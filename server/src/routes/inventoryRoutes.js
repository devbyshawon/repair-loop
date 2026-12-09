const express = require("express");

const {
    authenticateInventory,
    authorizeInventory,
} = require("../middleware/inventoryAuth");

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

const canView = authorizeInventory(
    "Inventory Officer",
    "Repair Centre Manager"
);

const canManageStock = authorizeInventory("Inventory Officer");

const canReview = authorizeInventory("Repair Centre Manager");

router.use(authenticateInventory);

router.get("/session", canView, (req, res) => {
    const isAdmin = req.user.role === "Admin";

    res.status(200).json({
        success: true,
        user: {
            _id: req.user._id,
            fullName: req.user.fullName,
            role: req.user.role,
            staffRole: req.user.staffRole,
        },
        permissions: {
            canManageStock:
                isAdmin ||
                (
                    req.user.role === "Staff" &&
                    req.user.staffRole === "Inventory Officer"
                ),
            canReviewAdjustments:
                isAdmin ||
                (
                    req.user.role === "Staff" &&
                    req.user.staffRole === "Repair Centre Manager"
                ),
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