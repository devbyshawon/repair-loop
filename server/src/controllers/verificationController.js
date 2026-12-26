const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const User = require("../models/User");
const generateSecureToken = require("../utils/generateSecureToken");
const { sendVerificationEmail } = require("../services/authEmailService");

const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
};

const hashToken = (token) => {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
};

const verifyEmail = async (req, res, next) => {
    try {
        const { token } = req.body;
        if (!token) {
            return res.status(400).json({
                success: false,
                code: "TOKEN_REQUIRED",
                message: "Verification token is required.",
            });
        }

        const hashedToken = hashToken(token);
        const user = await User.findOne({
            emailVerificationToken: hashedToken,
        }).select(
            "+emailVerificationToken +emailVerificationExpires"
        );

        if (!user) {
            return res.status(400).json({
                success: false,
                code: "INVALID_TOKEN",
                message: "This verification link is invalid or has already been used.",
            });
        }

        if (user.isEmailVerified) {
            return res.status(200).json({
                success: true,
                code: "ALREADY_VERIFIED",
                message: "Your email address is already verified.",
            });
        }

        if (!user.emailVerificationExpires || user.emailVerificationExpires <= new Date()) {
            user.emailVerificationToken = null;
            user.emailVerificationExpires = null;

            await user.save();

            return res.status(410).json({
                success: false,
                code: "TOKEN_EXPIRED",
                message: "Your verification link has expired. Please request a new one.",
            });
        }

        user.isEmailVerified = true;
        user.emailVerificationToken = null;
        user.emailVerificationExpires = null;
        user.emailVerificationLastSentAt = null;

        await user.save();
        return res.status(200).json({
            success: true,
            code: "EMAIL_VERIFIED",
            message: "Your email address has been verified successfully.",
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                role: user.role,
                isEmailVerified: user.isEmailVerified,
            },
        });

    } catch (error) {
        console.error("Email verification error:", error);
        return next(error);
    }
};

const resendVerificationEmail = async (req, res, next) => {
    try {
        const { email } = req.body;
        if (!email || !isValidEmail(email.trim())) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address.",
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const genericResponse = {
            success: true,
            message: "If an unverified account exists with this email, a verification email will be sent.",
        };

        const user = await User.findOne({
            email: normalizedEmail,
            authProvider: "local",
            isEmailVerified: false,
        }).select("+emailVerificationLastSentAt");

        if (!user) {
            return res.status(200).json(genericResponse);
        }

        // resend cooldown
        const cooldown = 60 * 1000;
        if (user.emailVerificationLastSentAt && Date.now() - user.emailVerificationLastSentAt.getTime() < cooldown) {
            return res.status(200).json(genericResponse);
        }

        const { rawToken, hashedToken } = generateSecureToken();
        const expiryHours = Number(process.env.EMAIL_VERIFICATION_EXPIRY_HOURS) || 24;

        user.emailVerificationToken = hashedToken;
        user.emailVerificationExpires = new Date(Date.now() + expiryHours * 60 * 60 * 1000);
        user.emailVerificationLastSentAt = new Date();
        await user.save();

        try {
            await sendVerificationEmail(
                user.email,
                user.fullName,
                rawToken,
                expiryHours
            );
        } catch (emailError) {
            console.error(
                "Resend verification email failed:",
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
        console.error("Resend verification error:", error);
        return next(error);
    }
};

const changeVerificationEmail = async (req, res, next) => {
    try {
        const { email, newEmail, password } = req.body;
        if (!email || !newEmail || !password) {
            return res.status(400).json({
                success: false,
                message: "Current email, new email, and password are required.",
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const normalizedNewEmail = newEmail.trim().toLowerCase();

        if (!isValidEmail(normalizedEmail) || !isValidEmail(normalizedNewEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please provide valid email addresses.",
            });
        }

        if (normalizedEmail === normalizedNewEmail) {
            return res.status(400).json({
                success: false,
                message: "New email must be different from the current email.",
            });
        }

        const user = await User.findOne({
            email: normalizedEmail,
            authProvider: "local",
            isEmailVerified: false,
        }).select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Unable to update this account's email address.",
            });
        }

        const passwordMatches = await bcrypt.compare(password, user.password);
        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Current password is incorrect.",
            });
        }

        const existingUser = await User.findOne({ email: normalizedNewEmail, });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "This email address is already registered.",
            });
        }

        const { rawToken, hashedToken } = generateSecureToken();
        const expiryHours = Number(process.env.EMAIL_VERIFICATION_EXPIRY_HOURS) || 24;

        user.email = normalizedNewEmail;
        user.emailVerificationToken = hashedToken;
        user.emailVerificationExpires = new Date(Date.now() + expiryHours * 60 * 60 * 1000);
        user.emailVerificationLastSentAt = new Date();

        await user.save();
        
        try {
            await sendVerificationEmail(
                user.email,
                user.fullName,
                rawToken,
                expiryHours
            );
        } catch (emailError) {
            console.error(
                "Changed-email verification delivery failed:",
                emailError.message
            );

            return res.status(202).json({
                success: true,
                emailSent: false,
                message: "Your email address was updated, but the verification email could not be sent. Please use the resend verification option to request a new email.",
            });
        }

        return res.status(200).json({
            success: true,
            emailSent: true,
            message: "Your email address has been updated. Please verify your new email.",
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                isEmailVerified: user.isEmailVerified,
            },
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "This email address is already registered.",
            });
        }

        console.error("Change verification email error:", error);
        return next(error);
    }
};

module.exports = { verifyEmail, resendVerificationEmail, changeVerificationEmail, };