const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const User = require("../src/models/User");

const DATABASE_NAME = "repairloop_demo";
const DEMO_PASSWORD = "Password1234";

const accounts = [
  {
    fullName: "Demo Customer",
    email: "customer@repairloop.demo",
    phone: "01710000001",
    role: "Customer",
  },
  {
    fullName: "Demo Manager",
    email: "manager@repairloop.demo",
    phone: "01710000002",
    role: "Manager",
  },
  {
    fullName: "Demo Technician",
    email: "technician@repairloop.demo",
    phone: "01710000003",
    role: "Technician",
  },
  {
    fullName: "Demo Inventory Officer",
    email: "inventory@repairloop.demo",
    phone: "01710000004",
    role: "Inventory Officer",
  },
  {
    fullName: "Demo Delivery Staff",
    email: "delivery@repairloop.demo",
    phone: "01710000005",
    role: "Delivery Staff",
  },
  {
    fullName: "Demo Admin",
    email: "admin@repairloop.demo",
    phone: "01710000006",
    role: "Admin",
  },
];

async function main() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Refusing to seed: NODE_ENV must be development.");
  }

  if (process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error("Set ALLOW_DEMO_SEED=true to allow demo seeding.");
  }

  if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
    throw new Error("MONGO_URI and JWT_SECRET must be configured.");
  }

  await mongoose.connect(process.env.MONGO_URI, {
    dbName: DATABASE_NAME,
  });

  if (mongoose.connection.name !== DATABASE_NAME) {
    throw new Error(
      `Wrong database: ${mongoose.connection.name}. Expected ${DATABASE_NAME}.`
    );
  }

  console.log("Connected to isolated database:", mongoose.connection.name);

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  for (const account of accounts) {
    await User.updateOne(
      { email: account.email },
      {
        $set: {
          ...account,
          password: passwordHash,
          authProvider: "local",
          isActive: true,
          isEmailVerified: true,
          acceptedTerms: true,
          emailVerificationToken: null,
          emailVerificationExpires: null,
        },
      },
      {
        upsert: true,
        runValidators: true,
      }
    );

    const saved = await User.findOne({ email: account.email })
      .select("+password");

    const passwordValid = await bcrypt.compare(
      DEMO_PASSWORD,
      saved.password
    );

    if (
      !saved ||
      saved.role !== account.role ||
      !saved.isActive ||
      !saved.isEmailVerified ||
      !passwordValid
    ) {
      throw new Error(`Verification failed for ${account.email}`);
    }

    console.log(`Verified: ${saved.role} — ${saved.email}`);
  }

  console.log("\nAll six demo accounts created and verified.");
  console.log("Password:", DEMO_PASSWORD);
}

main()
  .catch((error) => {
    console.error("\nDEMO ACCOUNT SEED FAILED:");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
