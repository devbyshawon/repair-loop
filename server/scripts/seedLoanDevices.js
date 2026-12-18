const path = require("path");
const mongoose = require("mongoose");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const LoanDevice = require("../src/models/LoanDevice");

async function seedLoanDevices() {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("This script is for development only.");
    }

    await mongoose.connect(process.env.MONGO_URI);

    if (mongoose.connection.name !== "repairloop_yeana_dev") {
      throw new Error(
        "Expected the repairloop_yeana_dev development database."
      );
    }

    await LoanDevice.init();

    const devices = [
      {
        deviceCode: "LOAN-PHONE-001",
        name: "Google Pixel 6a",
        category: "Smartphone",
        brand: "Google",
        model: "Pixel 6a",
        accessories: ["USB-C cable", "Charger"],
        condition: "Good",
        conditionNotes: "Minor scratches on the back. Screen intact.",
      },
      {
        deviceCode: "LOAN-LAPTOP-001",
        name: "Dell Latitude 5420",
        category: "Laptop",
        brand: "Dell",
        model: "Latitude 5420",
        accessories: ["Charger", "Laptop bag"],
        condition: "Good",
        conditionNotes: "Keyboard, screen, and charging checked.",
      },
      {
        deviceCode: "LOAN-TABLET-001",
        name: "Apple iPad 9th Generation",
        category: "Tablet",
        brand: "Apple",
        model: "iPad 9th Generation",
        accessories: ["Lightning cable", "Charger"],
        condition: "Excellent",
        conditionNotes: "No visible damage.",
      },
    ];

    for (const device of devices) {
      await LoanDevice.updateOne(
        { deviceCode: device.deviceCode },
        { $setOnInsert: device },
        { upsert: true, runValidators: true }
      );
    }

    console.log("Loan-device sample data saved successfully.");
    console.log(
      `Total loan devices: ${await LoanDevice.countDocuments()}`
    );
  } catch (error) {
    console.error("Seeding failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedLoanDevices();