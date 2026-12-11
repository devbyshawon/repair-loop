const express = require("express");
const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const requireVerifiedLoanEmail = require("../middleware/loanEligibilityMiddleware");

const {
  listMyLoanAgreements,
  requestMyLoanReturn,
} = require("../controllers/loanAgreementController");

const router = express.Router();

router.use(
  authenticateUser,
  authorizeRoles("Customer"),
  requireVerifiedLoanEmail
);

router.get("/mine", listMyLoanAgreements);
router.post("/:agreementId/return-request", requestMyLoanReturn);

module.exports = router;