const express = require("express");

const { createSupplierRequirement, getSupplierRequirement } = require('../controllers/feature_3/supplierRequirementController');
const { createSupplierOffer, getSupplierOffers, compareSupplierOffers } = require('../controllers/feature_3/supplierOfferController');
const { recordSupplierSelection, getSupplierSelection } = require('../controllers/feature_3/supplierSelectionController');

const authenticateUser = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

const router = express.Router();
router.use(authenticateUser);

router.post('/', authorizeRoles("Inventory Officer", "Admin"), createSupplierRequirement);
router.get("/:id", authorizeRoles("Inventory Officer", "Manager", "Admin"), getSupplierRequirement);
router.post("/:id/offers", authorizeRoles("Inventory Officer", "Admin"), createSupplierOffer);
router.get("/:id/offers", authorizeRoles("Inventory Officer", "Manager", "Admin"), getSupplierOffers);
router.get("/:id/comparison", authorizeRoles("Inventory Officer", "Manager", "Admin"), compareSupplierOffers);
router.patch("/:id/selection", authorizeRoles("Manager", "Admin"), recordSupplierSelection);
router.get("/:id/selection", authorizeRoles("Inventory Officer", "Manager", "Admin"), getSupplierSelection);

module.exports = router;