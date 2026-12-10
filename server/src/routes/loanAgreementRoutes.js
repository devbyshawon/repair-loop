const express = require("express");

const {
  listMyLoanAgreements,
  requestMyLoanReturn,
} = require("../controllers/loanAgreementController");

const {
  authenticateLoanUser,
  requireLoanCustomer,
} = require("../middleware/loanAuthMiddleware");

const router = express.Router();

router.use(authenticateLoanUser, requireLoanCustomer);

router.get("/mine", listMyLoanAgreements);
router.post("/:agreementId/return-request", requestMyLoanReturn);

module.exports = router;