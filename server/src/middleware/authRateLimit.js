const { rateLimit } = require("express-rate-limit");

const createAuthRateLimit = (max, message) => {
    return rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: max,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: {
            success: false,
            message,
        },
    });
};

const loginLimiter = createAuthRateLimit(
    Number(process.env.LOGIN_RATE_LIMIT_MAX) || 30,
    "Too many login attempts. Please try again later."
);

const registrationLimiter = createAuthRateLimit(
    Number(process.env.REGISTRATION_RATE_LIMIT_MAX) || 20,
    "Too many registration attempts. Please try again later."
);

const recoveryLimiter = createAuthRateLimit(
    Number(process.env.RECOVERY_RATE_LIMIT_MAX) || 15,
    "Too many password recovery requests. Please try again later."
);

const verificationLimiter = createAuthRateLimit(
    Number(process.env.VERIFICATION_RATE_LIMIT_MAX) || 15,
    "Too many verification requests. Please try again later."
);

module.exports = { loginLimiter, registrationLimiter, recoveryLimiter, verificationLimiter, };