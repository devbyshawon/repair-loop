const express = require("express");
const authenticateUser = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/authorizeRoles");
const requireVerifiedLoanEmail = require("../middleware/loanEligibilityMiddleware");

const {
  listMyLoanAgreements,
  requestMyLoanReturn,
} = require("../controllers/loanAgreementController");
const {
  listManagedLoanAgreements,
  issueManagedLoanDevice,
  receiveManagedLoanReturn,
  inspectManagedLoanReturn,
} = require("../controllers/loanAgreementManagementController");

const router = express.Router();
const managementAccess = [authenticateUser, authorizeRoles("Manager", "Admin")];
const customerAccess = [
  authenticateUser,
  authorizeRoles("Customer"),
  requireVerifiedLoanEmail,
];

router.get("/manage", managementAccess, listManagedLoanAgreements);
router.post("/:agreementId/issue", managementAccess, issueManagedLoanDevice);
router.post("/:agreementId/receive", managementAccess, receiveManagedLoanReturn);
router.post("/:agreementId/inspect", managementAccess, inspectManagedLoanReturn);

router.get("/mine", customerAccess, listMyLoanAgreements);
router.post("/:agreementId/return-request", customerAccess, requestMyLoanReturn);

module.exports = router;
