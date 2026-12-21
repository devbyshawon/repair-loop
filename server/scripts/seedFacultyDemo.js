
require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../src/models/User");

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;

const DEMO_USERS = [
  {
    fullName: "RepairLoop Demo Customer",
    email: "demo.customer@repairloop.local",
    phone: "01710000001",
    role: "Customer",
  },
  {
    fullName: "RepairLoop Demo Admin",
    email: "demo.admin@repairloop.local",
    phone: "01710000002",
    role: "Admin",
  },
  {
    fullName: "RepairLoop Demo Manager",
    email: "demo.manager@repairloop.local",
    phone: "01710000003",
    role: "Manager",
  },
  {
    fullName: "RepairLoop Demo Technician",
    email: "demo.technician@repairloop.local",
    phone: "01710000004",
    role: "Technician",
  },
  {
    fullName: "RepairLoop Demo Delivery Staff",
    email: "demo.delivery@repairloop.local",
    phone: "01710000005",
    role: "Delivery Staff",
  },
  {
    fullName: "RepairLoop Demo Inventory Officer",
    email: "demo.inventory@repairloop.local",
    phone: "01710000006",
    role: "Inventory Officer",
  },
];

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing from server/.env.");
  }

  if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 8) {
    throw new Error("Set DEMO_PASSWORD to a password of at least 8 characters.");
  }

  if (!/[A-Z]/.test(DEMO_PASSWORD) ||
      !/[a-z]/.test(DEMO_PASSWORD) ||
      !/[0-9]/.test(DEMO_PASSWORD)) {
    throw new Error("DEMO_PASSWORD must contain uppercase, lowercase and numeric characters.");
  }

  await mongoose.connect(process.env.MONGO_URI);

  try {
    const databaseName = mongoose.connection.name;

    if (!/(test|dev|local)/i.test(databaseName)) {
      throw new Error(
        `Refusing to seed database "${databaseName}". Use a development/test database.`
      );
    }

    console.log(`Connected to development database: ${databaseName}`);

    await User.init();

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
    const results = [];

    for (const data of DEMO_USERS) {
      const existing = await User.findOne({ email: data.email });

      if (existing && existing.role !== data.role) {
        throw new Error(
          `Role conflict for ${data.email}. Existing role is "${existing.role}", expected "${data.role}". No role was changed.`
        );
      }

      if (existing && existing.authProvider !== "local") {
        throw new Error(
          `${data.email} is not a local account. No account was changed.`
        );
      }

      if (existing) {
        existing.fullName = data.fullName;
        existing.phone = data.phone;
        existing.password = passwordHash;
        existing.isActive = true;
        existing.isEmailVerified = true;
        existing.acceptedTerms = true;
        await existing.save();

        results.push({ email: data.email, role: data.role, result: "Updated demo login" });
      } else {
        await User.create({
          ...data,
          password: passwordHash,
          authProvider: "local",
          isActive: true,
          isEmailVerified: true,
          acceptedTerms: true,
        });

        results.push({ email: data.email, role: data.role, result: "Created" });
      }
    }

    console.table(results);
    console.log("All six demo accounts are ready.");
    console.log("Use the DEMO_PASSWORD value for all six accounts.");
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error("Faculty demo account seeding failed:", error.message);
  process.exitCode = 1;
});