const express = require("express");

const { registerCustomer, registerWithGoogle, loginCustomer, loginWithGoogle } = require("../controllers/auth/authController");
const { verifyEmail, resendVerificationEmail, changeVerificationEmail, } = require("../controllers/auth/verificationController");
const { forgotPassword, resendPasswordResetLink, validateResetToken, resetPassword, } = require("../controllers/auth/passwordRecoveryController");

const router = express.Router();

router.post("/register", registerCustomer);
router.post("/google", registerWithGoogle);
router.post("/login", loginCustomer);
router.post("/google-login", loginWithGoogle);
router.post("/verify-email", verifyEmail);
router.post("/resend-verification", resendVerificationEmail);
router.post("/change-verification-email", changeVerificationEmail);
router.post("/forgot-password", forgotPassword);
router.post("/resend-reset-link", resendPasswordResetLink);
router.post("/validate-reset-token", validateResetToken);
router.post("/reset-password", resetPassword);

module.exports = router;