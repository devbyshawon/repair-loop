const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const {
    getSelectedOffers,
    listOrders,
    getOrder,
    createOrder,
    reviewOrder,
} = require("../controllers/purchaseOrderController");

const {
    recordDelivery,
    cancelQuantity,
    sendOrderEmail,
    getOrderHistory,
} = require("../controllers/purchaseOperationsController");

const {
    resolveOrderEmail,
} = require("../controllers/purchaseEmailResolutionController");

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

    res.json({
        success: true,
        user: {
            id: req.user._id,
            fullName: req.user.fullName,
            role,
        },
        permissions: {
            canManageOrders:
                role === "Inventory Officer" || role === "Admin",
            canReviewOrders:
                role === "Manager" || role === "Admin",
            canCancelQuantities:
                role === "Manager" || role === "Admin",
            canResolveEmail:
                role === "Manager" || role === "Admin",
        },
    });
});

router.get("/offers", canManage, getSelectedOffers);

router.get("/", canView, listOrders);
router.post("/", canManage, createOrder);

router.get("/:id/history", canView, getOrderHistory);

router.patch("/:id/review", canReview, reviewOrder);

router.post("/:id/send", canManage, sendOrderEmail);

router.post(
    "/:id/emails/:attemptId/resolve",
    canReview,
    resolveOrderEmail
);

router.post("/:id/receipts", canManage, recordDelivery);

router.post("/:id/cancellations", canReview, cancelQuantity);

router.get("/:id", canView, getOrder);

module.exports = router;