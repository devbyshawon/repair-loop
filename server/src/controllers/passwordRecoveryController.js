const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const generateSecureToken = require("../utils/generateSecureToken");
const { sendPasswordResetEmail, } = require("../services/authEmailService");

const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

const hashToken = (token) => {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
};

const validatePassword = (password) => {
    if (password.length < 8) {
        return "Password must contain at least 8 characters.";
    }

    if (!/[A-Z]/.test(password)) {
        return "Password must contain at least one uppercase letter.";
    }

    if (!/[a-z]/.test(password)) {
        return "Password must contain at least one lowercase letter.";
    }

    if (!/[0-9]/.test(password)) {
        return "Password must contain at least one number.";
    }

    return null;
};

const forgotPassword = async (req, res, next) => {
    try {
        const { email } = req.body;
        if (typeof email !== "string" || !isValidEmail(email.trim())) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address.",
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const genericResponse = {
            success: true,
            message:
                "If an account exists with this email, password reset instructions will be sent.",
        };

        const user = await User.findOne({
            email: normalizedEmail,
            authProvider: "local",
        }).select("+passwordResetLastSentAt");

        if (!user) {
            return res.status(200).json(genericResponse);
        }

        const cooldown = 60 * 1000;

        if (user.passwordResetLastSentAt &&
            Date.now() - user.passwordResetLastSentAt.getTime() < cooldown) {
            return res.status(200).json(genericResponse);
        }

        const { rawToken, hashedToken } = generateSecureToken();
        const expiryMinutes = Number(process.env.PASSWORD_RESET_EXPIRY_MINUTES) || 60;

        user.passwordResetToken = hashedToken;
        user.passwordResetExpires = new Date(
            Date.now() + expiryMinutes * 60 * 1000
        );
        user.passwordResetLastSentAt = new Date();

        await user.save();

        try {
            await sendPasswordResetEmail(
                user.email,
                rawToken,
                expiryMinutes
            );
        } catch (emailError) {
            console.error(
                "Password reset email delivery failed:",
                emailError.message
            );

            return res.status(202).json({
                success: true,
                emailSent: false,
                message: genericResponse.message,
            });
        }

        return res.status(200).json({
            ...genericResponse,
            emailSent: true,
        });
    } catch (error) {
        console.error("Forgot password error:", error);
        return next(error);
    }
};

const resendPasswordResetLink = forgotPassword;

const validateResetToken = async (req, res, next) => {
    try {
        const { token } = req.body;
        if (typeof token !== "string" || !token.trim()) {
            return res.status(400).json({
                success: false,
                code: "TOKEN_REQUIRED",
                message: "Password reset token is required.",
            });
        }

        const hashedToken = hashToken(token);
        const user = await User.findOne({
            passwordResetToken: hashedToken,
            authProvider: "local",
        }).select(
            "+passwordResetToken +passwordResetExpires +passwordResetLastSentAt"
        );
        if (!user) {
            return res.status(400).json({
                success: false,
                code: "INVALID_TOKEN",
                message:
                    "This password reset link is invalid or has already been used.",
            });
        }

        if (!user.passwordResetExpires || user.passwordResetExpires <= new Date()) {
            user.passwordResetToken = null;
            user.passwordResetExpires = null;
            user.passwordResetLastSentAt = null;

            await user.save();

            return res.status(410).json({
                success: false,
                code: "TOKEN_EXPIRED",
                message:
                    "Your password reset link has expired. Please request a new one.",
            });
        }

        return res.status(200).json({
            success: true,
            code: "VALID_TOKEN",
            message: "Password reset link is valid.",
        });
    } catch (error) {
        console.error("Reset token validation error:", error);
        return next(error);
    }
};

const resetPassword = async (req, res, next) => {
    try {
        const { token, newPassword, confirmPassword, } = req.body;
        if (typeof token !== "string" || typeof newPassword !== "string" || typeof confirmPassword !== "string" || !token.trim() || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message:
                    "Token, new password, and confirm password are required.",
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "Passwords do not match.",
            });
        }

        const passwordError = validatePassword(newPassword);
        if (passwordError) {
            return res.status(400).json({
                success: false,
                message: passwordError,
            });
        }

        const hashedToken = hashToken(token);
        const user = await User.findOne({
            passwordResetToken: hashedToken,
            authProvider: "local",
        }).select(
            "+passwordResetToken +passwordResetExpires"
        );
        if (!user) {
            return res.status(400).json({
                success: false,
                code: "INVALID_TOKEN",
                message:
                    "This password reset link is invalid or has already been used.",
            });
        }

        if (!user.passwordResetExpires || user.passwordResetExpires <= new Date()) {
            user.passwordResetToken = null;
            user.passwordResetExpires = null;
            user.passwordResetLastSentAt = null;

            await user.save();

            return res.status(410).json({
                success: false,
                code: "TOKEN_EXPIRED",
                message:
                    "Your password reset link has expired. Please request a new one.",
            });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 12);
        user.password = hashedPassword;

        // Verify email for invited employee accounts.
        if (user.role !== "Customer") {
            user.isEmailVerified = true;
        }

        user.passwordResetToken = null;
        user.passwordResetExpires = null;
        user.passwordResetLastSentAt = null;

        await user.save();

        return res.status(200).json({
            success: true,
            code: "PASSWORD_RESET_SUCCESS",
            message:
                "Your password has been updated successfully. You can now log in.",
        });
    } catch (error) {
        console.error("Reset password error:", error);
        return next(error);
    }
};

module.exports = { forgotPassword, resendPasswordResetLink, validateResetToken, resetPassword, };