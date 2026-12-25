const express = require("express");
const router = express.Router();

const { loginLimiter, registrationLimiter, recoveryLimiter,
    verificationLimiter, } = require("../middleware/authRateLimit");
const { registerCustomer, registerWithGoogle, loginCustomer,
    loginWithGoogle } = require("../controllers/authController");
const { verifyEmail, resendVerificationEmail,
    changeVerificationEmail, } = require("../controllers/verificationController");
const { forgotPassword, resendPasswordResetLink, validateResetToken,
    resetPassword, } = require("../controllers/passwordRecoveryController");

    
router.post("/register", registrationLimiter, registerCustomer);
router.post("/google", registrationLimiter, registerWithGoogle);
router.post("/login", loginLimiter, loginCustomer);
router.post("/google-login", loginLimiter, loginWithGoogle);
router.post("/verify-email", verificationLimiter, verifyEmail);
router.post("/resend-verification", verificationLimiter, resendVerificationEmail);
router.post("/change-verification-email", verificationLimiter, changeVerificationEmail);
router.post("/forgot-password", recoveryLimiter, forgotPassword);
router.post("/resend-reset-link", recoveryLimiter, resendPasswordResetLink);
router.post("/validate-reset-token", recoveryLimiter, validateResetToken);
router.post("/reset-password", recoveryLimiter, resetPassword);

module.exports = router;