const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const generateSecureToken = require("../utils/generateSecureToken");

const { sendEmployeeInvitationEmail, } = require("../services/authEmailService");

const ALLOWED_EMPLOYEE_ROLES = ["Manager", "Technician", "Inventory Officer", "Delivery Staff"];

const MANAGER_MANAGEABLE_ROLES = ["Technician", "Inventory Officer", "Delivery Staff"];

const getManageableRoles = (user) => {
    if (user?.role === "Admin") {
        return ALLOWED_EMPLOYEE_ROLES;
    }

    if (user?.role === "Manager") {
        return MANAGER_MANAGEABLE_ROLES;
    }

    return [];
};

const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

const isValidPhone = (phone) => {
    return /^\+?[0-9]{7,15}$/.test(phone);
};

const createEmployee = async (req, res, next) => {
    try {
        const { fullName, email, phone, role } = req.body;
        if (typeof fullName !== "string" || typeof email !== "string" ||
            typeof phone !== "string" || typeof role !== "string" || !fullName.trim() ||
            !email.trim() || !phone.trim() || !role.trim()) {
            return res.status(400).json({
                success: false,
                message: "Full name, email, phone, and role are required.",
            });
        }

        const normalizedName = fullName.trim();
        const normalizedEmail = email.trim().toLowerCase();
        const normalizedPhone = phone.trim();

        if (normalizedName.length < 2 || normalizedName.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Full name must contain 2 to 100 characters.",
            });
        }

        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address.",
            });
        }

        if (!isValidPhone(normalizedPhone)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid phone number.",
            });
        }

        if (!ALLOWED_EMPLOYEE_ROLES.includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Invalid employee role.",
            });
        }

        const manageableRoles = getManageableRoles(req.user);
        if (!manageableRoles.includes(role)) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to create an employee with this role.",
            });
        }

        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists.",
            });
        }

        //Temporary Password
        const temporaryPassword = crypto.randomBytes(32).toString("hex");
        const hashedPassword = await bcrypt.hash(temporaryPassword, 12);

        // Single-use invitation token.
        const { rawToken, hashedToken } = generateSecureToken();

        const expiryMinutes = Number(process.env.PASSWORD_RESET_EXPIRY_MINUTES) || 60;

        const employee = await User.create({
            fullName: normalizedName,
            email: normalizedEmail,
            phone: normalizedPhone,
            password: hashedPassword,
            role,
            authProvider: "local",
            isActive: true,
            isEmailVerified: false,
            passwordResetToken: hashedToken,
            passwordResetExpires: new Date(Date.now() + expiryMinutes * 60 * 1000),
            passwordResetLastSentAt: null,
        });

        try {
            await sendEmployeeInvitationEmail(
                employee.email,
                employee.fullName,
                employee.role,
                rawToken,
                expiryMinutes
            );
        } catch (emailError) {
            console.error(
                "Employee invitation email failed:",
                emailError.message
            );

            await User.findByIdAndDelete(employee._id);
            return res.status(502).json({
                success: false,
                message:
                    "Employee account could not be created because the invitation email failed. Please try again.",
            });
        }

        return res.status(201).json({
            success: true,
            message: "Employee account created and invitation email sent.",
            employee: {
                id: employee._id,
                fullName: employee.fullName,
                email: employee.email,
                phone: employee.phone,
                role: employee.role,
                isActive: employee.isActive,
                isEmailVerified: employee.isEmailVerified,
            },
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists.",
            });
        }

        console.error("Create employee error:", error);
        return next(error);
    }
};

const getEmployees = async (req, res, next) => {
    try {
        const { role } = req.query;
        const manageableRoles = getManageableRoles(req.user);
        const filter = { role: { $in: manageableRoles } };

        if (role) {
            if (!manageableRoles.includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid employee role filter.",
                });
            }
            filter.role = role;
        }

        const employees = await User.find(filter).sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: employees.length,
            employees,
        });

    } catch (error) {
        console.error("Get employees error:", error);
        return next(error);
    }
};

const updateEmployee = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { fullName, phone, role } = req.body;

        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid employee ID.",
            });
        }

        if (fullName === undefined && phone === undefined && role === undefined) {
            return res.status(400).json({
                success: false,
                message: "Provide at least one field to update.",
            });
        }

        const manageableRoles = getManageableRoles(req.user);

        const employee = await User.findOne({
            _id: id,
            role: { $in: manageableRoles },
        });
        if (!employee) {
            return res.status(404).json({
                success: false,
                message: "Employee account not found.",
            });
        }

        if (fullName !== undefined) {
            if (typeof fullName !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid employee name.",
                });
            }

            const normalizedName = fullName.trim();
            if (normalizedName.length < 2 || normalizedName.length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Full name must contain 2 to 100 characters.",
                });
            }
            employee.fullName = normalizedName;
        }

        if (phone !== undefined) {
            if (typeof phone !== "string" || !isValidPhone(phone.trim())) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid phone number.",
                });
            }
            employee.phone = phone.trim();
        }

        if (role !== undefined) {
            if (!manageableRoles.includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid employee role.",
                });
            }
            employee.role = role;
        }

        await employee.save();
        return res.status(200).json({
            success: true,
            message: "Employee account updated successfully.",
            employee: {
                id: employee._id,
                fullName: employee.fullName,
                email: employee.email,
                phone: employee.phone,
                role: employee.role,
                isActive: employee.isActive,
                isEmailVerified: employee.isEmailVerified,
            },
        });

    } catch (error) {
        console.error("Update employee error:", error);
        return next(error);
    }
};

const updateEmployeeStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { isActive } = req.body;

        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid employee ID.",
            });
        }

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "isActive must be a boolean value.",
            });
        }

        const manageableRoles = getManageableRoles(req.user);

        const employee = await User.findOne({
            _id: id,
            role: { $in: manageableRoles },
        });
        if (!employee) {
            return res.status(404).json({
                success: false,
                message: "Employee account not found.",
            });
        }

        employee.isActive = isActive;
        await employee.save();
        return res.status(200).json({
            success: true,
            message: isActive
                ? "Employee account activated successfully."
                : "Employee account deactivated successfully.",
            employee: {
                id: employee._id,
                fullName: employee.fullName,
                email: employee.email,
                role: employee.role,
                isActive: employee.isActive,
            },
        });

    } catch (error) {
        console.error("Update employee status error:", error);
        return next(error);
    }
};

module.exports = { createEmployee, getEmployees, updateEmployee, updateEmployeeStatus, };