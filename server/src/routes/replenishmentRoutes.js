const express = require("express");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const {
    listParts,
    getSuggestions,
    listPlans,
    getPlan,
    createPlan,
    reviewPlan,
} = require("../controllers/replenishmentController");

const {
    getSelectedOffers,
    getPlanPurchasing,
    createPlanOrder,
} = require("../controllers/replenishmentPurchasingController");

const router = express.Router();

const canView = authorizeRoles(
    "Inventory Officer",
    "Manager",
    "Admin"
);

const canPrepare = authorizeRoles(
    "Inventory Officer",
    "Admin"
);

const canCreate = authorizeRoles("Inventory Officer");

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
            canPreparePlans:
                role === "Inventory Officer" || role === "Admin",
            canReviewPlans:
                role === "Manager" || role === "Admin",
            canCreatePlans: role === "Inventory Officer",
        },
    });
});

router.get("/parts", canView, listParts);
router.get("/offers", canPrepare, getSelectedOffers);
router.post("/suggestions", canCreate, getSuggestions);

router.get("/", canView, listPlans);
router.post("/", canCreate, createPlan);

router.get("/:id/purchasing", canView, getPlanPurchasing);

router.post(
    "/:id/items/:itemId/orders",
    canPrepare,
    createPlanOrder
);

router.patch("/:id/review", canReview, reviewPlan);
router.get("/:id", canView, getPlan);

module.exports = router;