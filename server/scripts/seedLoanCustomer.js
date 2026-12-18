const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const User = require("../src/models/User");

async function seedLoanCustomer() {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("This script is for development only.");
    }

    await mongoose.connect(process.env.MONGO_URI);

    if (mongoose.connection.name !== "repairloop_yeana_dev") {
      throw new Error("This script requires the RepairLoop development database.");
    }

    await User.init();

    const email = "loan.customer@example.test";
    const existingUser = await User.findOne({ email });

    if (existingUser) {
  if (!process.argv.includes("--reset-password")) {
    console.log("Development test customer already exists.");
    console.log("Existing account was not changed.");
    return;
  }

  if (
    existingUser.role !== "Customer" ||
    existingUser.authProvider !== "local"
  ) {
    throw new Error("Expected a local development Customer account.");
  }

  const password = `Loan!1${crypto.randomBytes(18).toString("hex")}`;

  existingUser.password = await bcrypt.hash(password, 12);
  await existingUser.save();

  console.log("Development test customer password reset.");
  console.log(`Email: ${email}`);
  console.log(`Password: ${password}`);
  return;
}

    const password = `Loan!1${crypto.randomBytes(18).toString("hex")}`;
    const hashedPassword = await bcrypt.hash(password, 12);

    await User.create({
      fullName: "Loan Test Customer",
      email,
      phone: "01000000000",
      password: hashedPassword,
      role: "Customer",
      authProvider: "local",

      // Test fixture only; this does not test email verification.
      isEmailVerified: true,
      acceptedTerms: true,
    });

    console.log("Development test customer created successfully.");
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log("Keep these test login details privately for the next step.");
  } catch (error) {
    console.error("Customer seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedLoanCustomer();