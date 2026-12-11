const express = require("express");
const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const requireVerifiedLoanEmail = require("../middleware/loanEligibilityMiddleware");

const {
  createLoanRequest,
  listMyLoanRequests,
} = require("../controllers/loanRequestController");

const router = express.Router();

router.use(
  authenticateUser,
  authorizeRoles("Customer"),
  requireVerifiedLoanEmail
);

router.post("/", createLoanRequest);
router.get("/mine", listMyLoanRequests);

module.exports = router;