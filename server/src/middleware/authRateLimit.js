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
    10, "Too many login attempts. Please try again later."
);

const registrationLimiter = createAuthRateLimit(
    5, "Too many registration attempts. Please try again later."
);

const recoveryLimiter = createAuthRateLimit(
    5, "Too many password recovery requests. Please try again later."
);

const verificationLimiter = createAuthRateLimit(
    5, "Too many verification requests. Please try again later."
);

module.exports = { loginLimiter, registrationLimiter, recoveryLimiter, verificationLimiter, };