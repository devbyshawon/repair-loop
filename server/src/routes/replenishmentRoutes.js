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
        },
    });
});

router.get("/parts", canView, listParts);
router.post("/suggestions", canPrepare, getSuggestions);

router.get("/", canView, listPlans);
router.post("/", canPrepare, createPlan);

router.patch("/:id/review", canReview, reviewPlan);
router.get("/:id", canView, getPlan);

module.exports = router;