const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const User = require("../src/models/User");

const setup = async () => {
    if (process.env.NODE_ENV !== "development") {
        throw new Error("This script is for development only.");
    }

    const secret = process.env.JWT_SECRET;

    if (!secret || secret === "your_long_random_secret") {
        throw new Error("Configure JWT_SECRET first.");
    }

    await mongoose.connect(process.env.MONGO_URI);

    const accounts = [
        {
            key: "officer",
            fullName: "Inventory Test Officer",
            email: "inventory.officer@example.test",
            staffRole: "Inventory Officer",
        },
        {
            key: "manager",
            fullName: "Inventory Test Manager",
            email: "inventory.manager@example.test",
            staffRole: "Repair Centre Manager",
        },
    ];

    const credentials = {};

    for (const account of accounts) {
        let user = await User.findOne({ email: account.email });

        if (user) {
            if (
                user.role !== "Staff" ||
                user.staffRole !== account.staffRole ||
                !user.isEmailVerified
            ) {
                throw new Error(
                    `Existing test account has unexpected permissions: ${account.email}`
                );
            }
        } else {
            const password = crypto.randomBytes(24).toString("hex");

            user = await User.create({
                fullName: account.fullName,
                email: account.email,
                phone: "01700000000",
                password: await bcrypt.hash(password, 12),
                role: "Staff",
                staffRole: account.staffRole,
                authProvider: "local",
                isEmailVerified: true,
                acceptedTerms: true,
            });
        }

        credentials[account.key] = {
            id: user._id.toString(),
            email: user.email,
            token: jwt.sign(
                { id: user._id, role: user.role },
                secret,
                { algorithm: "HS256", expiresIn: "2h" }
            ),
        };
    }

    fs.writeFileSync(
        path.join(__dirname, "../.inventory-test-tokens.json"),
        JSON.stringify(credentials, null, 2),
        { mode: 0o600 }
    );

    console.log("Inventory Officer and Manager test accounts are ready.");
    console.log("Local test tokens saved; they expire in two hours.");
};

setup()
    .catch(() => {
        console.error(
            "Test setup failed. Check the database connection, JWT secret, and test account roles."
        );
        process.exitCode = 1;
    })
    .finally(async () => {
        await mongoose.disconnect();
    });