const express = require("express");
const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const requireVerifiedLoanEmail = require("../middleware/loanEligibilityMiddleware");

const {
  createLoanRequest,
  listMyLoanRequests,
} = require("../controllers/loanRequestController");
const {
  listManagedLoanRequests,
  approveManagedLoanRequest,
  rejectManagedLoanRequest,
} = require("../controllers/loanReviewController");

const router = express.Router();
const reviewerAccess = [authenticateUser, authorizeRoles("Manager", "Admin")];
const customerAccess = [
  authenticateUser,
  authorizeRoles("Customer"),
  requireVerifiedLoanEmail,
];

router.get("/manage", reviewerAccess, listManagedLoanRequests);
router.post("/:requestId/approve", reviewerAccess, approveManagedLoanRequest);
router.post("/:requestId/reject", reviewerAccess, rejectManagedLoanRequest);

router.post("/", customerAccess, createLoanRequest);
router.get("/mine", customerAccess, listMyLoanRequests);

module.exports = router;
