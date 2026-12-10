require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const connectDB = require("../config/db");
const User = require("../models/User");

const createInitialAdmin = async () => {
    try {
        const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD } = process.env;
        if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PHONE || !ADMIN_PASSWORD) {
            throw new Error(
                "ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, and ADMIN_PASSWORD must be configured."
            );
        }

        if (ADMIN_PASSWORD.length < 8) {
            throw new Error("Admin password must contain at least 8 characters.");
        }

        await connectDB();

        const existingAdmin = await User.findOne({ role: "Admin" });
        if (existingAdmin) {
            console.log("An Admin account already exists. No changes made.");
            return;
        }

        const normalizedEmail = ADMIN_EMAIL.trim().toLowerCase();
        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            throw new Error(
                "This email already belongs to another account. Choose a different Admin email."
            );
        }

        const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 12);

        const admin = await User.create({
            fullName: ADMIN_NAME.trim(),
            email: normalizedEmail,
            phone: ADMIN_PHONE.trim(),
            password: hashedPassword,
            role: "Admin",
            authProvider: "local",
            isActive: true,
            isEmailVerified: true,
        });

        console.log("Initial Admin account created successfully.");
        console.log(`Admin email: ${admin.email}`);

    } catch (error) {
        console.error("Admin seed failed:", error.message);
        process.exitCode = 1;

    } finally {
        await mongoose.disconnect();
    }
};

createInitialAdmin();