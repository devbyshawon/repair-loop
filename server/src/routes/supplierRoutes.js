const express = require("express");

const {
    createSupplierRequirement,
    getSupplierRequirements,
    getSupplierRequirement,
    linkSupplierRequirementPart,
} = require("../controllers/supplierRequirementController");

const {
    createSupplierOffer,
    getSupplierOffers,
    compareSupplierOffers,
} = require("../controllers/supplierOfferController");

const {
    recordSupplierSelection,
    getSupplierSelection,
} = require("../controllers/supplierSelectionController");

const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");

const router = express.Router();

const canView = authorizeRoles(
    "Inventory Officer",
    "Manager",
    "Admin"
);

const canCreate = authorizeRoles(
    "Inventory Officer",
    "Admin"
);

const canSelect = authorizeRoles(
    "Manager",
    "Admin"
);

router.use(authenticateUser);

router.get("/", canView, getSupplierRequirements);
router.post("/", canCreate, createSupplierRequirement);

router.get("/:id", canView, getSupplierRequirement);
router.patch("/:id/part", canCreate, linkSupplierRequirementPart);
router.post("/:id/offers", canCreate, createSupplierOffer);
router.get("/:id/offers", canView, getSupplierOffers);
router.get("/:id/comparison", canView, compareSupplierOffers);

router.patch("/:id/selection", canSelect, recordSupplierSelection);
router.get("/:id/selection", canView, getSupplierSelection);

module.exports = router;