const express = require("express");

const {
  createLoanRequest,
  listMyLoanRequests,
} = require("../controllers/loanRequestController");

const {
  authenticateLoanUser,
  requireLoanCustomer,
} = require("../middleware/loanAuthMiddleware");

const router = express.Router();

router.use(authenticateLoanUser, requireLoanCustomer);

router.post("/", createLoanRequest);
router.get("/mine", listMyLoanRequests);

module.exports = router;