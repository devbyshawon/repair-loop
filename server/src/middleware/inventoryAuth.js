const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const User = require("../models/User");

const authenticateInventory = async (req, res, next) => {
    const authorization = req.get("Authorization") || "";
    const match = authorization.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
        return res.status(401).json({
            success: false,
            message: "Please log in to access inventory.",
        });
    }

    const secret = process.env.JWT_SECRET;

    if (!secret || secret === "your_long_random_secret") {
        return res.status(500).json({
            success: false,
            message: "The server JWT secret has not been configured.",
        });
    }

    let payload;

    try {
        payload = jwt.verify(match[1], secret, {
            algorithms: ["HS256"],
        });

        if (
            !payload ||
            typeof payload !== "object" ||
            !mongoose.isObjectIdOrHexString(payload.id)
        ) {
            throw new Error("Invalid token payload.");
        }
    } catch {
        return res.status(401).json({
            success: false,
            message: "Your login token is invalid or expired.",
        });
    }

    try {
        const user = await User.findById(payload.id)
            .select("_id fullName role staffRole isEmailVerified")
            .lean();

        if (!user || !user.isEmailVerified) {
            return res.status(401).json({
                success: false,
                message: "A verified account is required.",
            });
        }

        req.user = user;
        return next();
    } catch (error) {
        return next(error);
    }
};

const authorizeInventory = (...allowedStaffRoles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Authentication is required.",
            });
        }

        // Administrators can manage inventory access and operations.
        if (req.user.role === "Admin") {
            return next();
        }

        if (
            req.user.role === "Staff" &&
            allowedStaffRoles.includes(req.user.staffRole)
        ) {
            return next();
        }

        return res.status(403).json({
            success: false,
            message: "You do not have permission for this inventory action.",
        });
    };
};

module.exports = {
    authenticateInventory,
    authorizeInventory,
};