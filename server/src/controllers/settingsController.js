
const bcrypt = require("bcryptjs");
const User = require("../models/User");

const isValidPhone = (phone) => {
    return /^\+?[0-9]{7,15}$/.test(phone);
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

const getMySettings = async (req, res, next) => {
    try {
        const user = req.user;

        return res.status(200).json({
            success: true,
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone || "",
                role: user.role,
                isActive: user.isActive,
                isEmailVerified: user.isEmailVerified,
                authProvider: user.authProvider,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt,
            },
        });
    } catch (error) {
        console.error("Get settings error:", error);
        return next(error);
    }
};

const updateMyProfile = async (req, res, next) => {
    try {
        const { fullName, phone } = req.body;

        if (fullName === undefined && phone === undefined) {
            return res.status(400).json({
                success: false,
                message: "Provide at least one field to update.",
            });
        }

        const user = req.user;

        if (fullName !== undefined) {
            if (typeof fullName !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid full name.",
                });
            }

            const normalizedName = fullName.trim();

            if (normalizedName.length < 2 || normalizedName.length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Full name must contain 2 to 100 characters.",
                });
            }

            user.fullName = normalizedName;
        }

        if (phone !== undefined) {
            if (typeof phone !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid phone number.",
                });
            }

            const normalizedPhone = phone.trim();

            if (normalizedPhone && !isValidPhone(normalizedPhone)) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid phone number.",
                });
            }

            if (user.authProvider === "local" && !normalizedPhone) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number is required.",
                });
            }

            user.phone = normalizedPhone;
        }

        await user.save();

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully.",
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone || "",
                role: user.role,
                isActive: user.isActive,
                isEmailVerified: user.isEmailVerified,
                authProvider: user.authProvider,
            },
        });
    } catch (error) {
        console.error("Update profile error:", error);
        return next(error);
    }
};

const changeMyPassword = async (req, res, next) => {
    try {
        const { currentPassword, newPassword, confirmPassword } = req.body;

        if (!currentPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "Current password, new password, and confirm password are required.",
            });
        }

        if (typeof currentPassword !== "string" ||
            typeof newPassword !== "string" ||
            typeof confirmPassword !== "string") {
            return res.status(400).json({
                success: false,
                message: "Invalid password values.",
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "New password and confirm password do not match.",
            });
        }

        const passwordError = validatePassword(newPassword);

        if (passwordError) {
            return res.status(400).json({
                success: false,
                message: passwordError,
            });
        }

        const user = await User.findById(req.user._id).select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User account not found.",
            });
        }

        if (user.authProvider !== "local" || !user.password) {
            return res.status(400).json({
                success: false,
                message: "Password changes are not available for Google accounts.",
            });
        }

        const currentPasswordMatches = await bcrypt.compare(
            currentPassword,
            user.password
        );

        if (!currentPasswordMatches) {
            return res.status(401).json({
                success: false,
                message: "Current password is incorrect.",
            });
        }

        const isSamePassword = await bcrypt.compare(
            newPassword,
            user.password
        );

        if (isSamePassword) {
            return res.status(400).json({
                success: false,
                message: "Your new password must be different from your current password.",
            });
        }

        user.password = await bcrypt.hash(newPassword, 12);

        await user.save();

        return res.status(200).json({
            success: true,
            message: "Password changed successfully.",
        });
    } catch (error) {
        console.error("Change password error:", error);
        return next(error);
    }
};

module.exports = {
    getMySettings,
    updateMyProfile,
    changeMyPassword,
};