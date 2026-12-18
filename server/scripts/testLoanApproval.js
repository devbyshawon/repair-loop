const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const User = require("../src/models/User");
const LoanDevice = require("../src/models/LoanDevice");
const LoanRequest = require("../src/models/LoanRequest");
const LoanAgreement = require("../src/models/LoanAgreement");

const {
  approveLoanRequest,
  rejectLoanRequest,
} = require("../src/services/loanApprovalService");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const newId = () => new mongoose.Types.ObjectId();

const userIds = [newId(), newId(), newId()];
const deviceIds = [newId(), newId()];
const requestIds = [newId(), newId(), newId(), newId()];

let safeToClean = false;

async function runTests() {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Run this script in development only.");
    }

    const uri = new URL(process.env.MONGO_URI);

    if (!["", "/", "/repairloop_yeana_dev"].includes(uri.pathname)) {
      throw new Error("Unexpected MongoDB URI database path. Refusing to run tests.");
    }

    uri.pathname = `/${TEST_DATABASE}`;

    await mongoose.connect(uri.toString());

    if (mongoose.connection.name !== TEST_DATABASE) {
      throw new Error("Unexpected test database.");
    }

    safeToClean = true;

    await User.init();
    await LoanDevice.init();
    await LoanRequest.init();
    await LoanAgreement.init();

    const tag = crypto.randomBytes(8).toString("hex");
    const password = await bcrypt.hash(
      crypto.randomBytes(24).toString("hex"),
      12
    );

    await User.create(
      userIds.map((_id, index) => ({
        _id,
        fullName: `F4 Test User ${index + 1}`,
        email: `f4-${tag}-${index}@example.test`,
        phone: "01000000000",
        password,
        role: index === 2 ? "Manager" : "Customer",
        authProvider: "local",
        isEmailVerified: true,
        acceptedTerms: true,
      }))
    );

    await LoanDevice.create(
      deviceIds.map((_id, index) => ({
        _id,
        deviceCode: `F4-TEST-${tag}-${index}`,
        name: `F4 Test Device ${index + 1}`,
        category: "Laptop",
        brand: "Test",
        model: "Test model",
        condition: "Good",
        accessories: ["Charger"],
        status: "Available",
      }))
    );

    const requests = await LoanRequest.create(
      requestIds.map((_id, index) => ({
        _id,
        customer: userIds[index % 2],
        device: deviceIds[index < 2 ? 0 : 1],
        contactName: `F4 Test Customer ${(index % 2) + 1}`,
        contactPhone: "01000000000",
      }))
    );

    const approve = (request) =>
      approveLoanRequest({
        requestId: request._id,
        actorId: userIds[2],
        lendingTerms: "Return the device and charger by the agreed due date.",
      });

    // Two approvals compete for the same device.
    const results = await Promise.allSettled([
      approve(requests[0]),
      approve(requests[1]),
    ]);

    const successful = results.filter(
      (result) => result.status === "fulfilled"
    );
    const unsuccessful = results.filter(
      (result) => result.status === "rejected"
    );

    assert.equal(successful.length, 1);
    assert.equal(unsuccessful.length, 1);
    assert.equal(unsuccessful[0].reason.statusCode, 409);

    const agreement = successful[0].value;
    const reservedDevice = await LoanDevice.findById(deviceIds[0]);
    const approvedRequest = await LoanRequest.findById(agreement.request);

    assert.equal(reservedDevice.status, "Reserved");
    assert.equal(String(reservedDevice.activeLoan), String(agreement._id));
    assert.equal(approvedRequest.status, "Approved");
    assert.equal(
      String(approvedRequest.loanAgreement),
      String(agreement._id)
    );
    assert.equal(
      await LoanAgreement.countDocuments({ device: deviceIds[0] }),
      1
    );

    console.log("PASS: competing approvals reserve the device only once.");

    await assert.rejects(
      () => approve(approvedRequest),
      (error) => error.statusCode === 409
    );

    console.log("PASS: approving the same request again is blocked.");

    const rejected = await rejectLoanRequest({
      requestId: requests[2]._id,
      actorId: userIds[2],
      reason: "Development rejection test.",
    });

    assert.equal(rejected.status, "Rejected");
    assert.equal(rejected.decisionReason, "Development rejection test.");

    const availableDevice = await LoanDevice.findById(deviceIds[1]);
    assert.equal(availableDevice.status, "Available");
    assert.equal(availableDevice.activeLoan, null);

    console.log("PASS: rejection records the reason and keeps the device available.");

    // Simulate agreement-save failure after the device reservation.
    const originalSave = LoanAgreement.prototype.save;

    try {
      LoanAgreement.prototype.save = async function (...args) {
        if (String(this.request) === String(requests[3]._id)) {
          throw new Error("Intentional rollback test");
        }

        return originalSave.apply(this, args);
      };

      await assert.rejects(
        () => approve(requests[3]),
        /Intentional rollback test/
      );
    } finally {
      LoanAgreement.prototype.save = originalSave;
    }

    const rolledBackDevice = await LoanDevice.findById(deviceIds[1]);
    const unchangedRequest = await LoanRequest.findById(requests[3]._id);

    assert.equal(rolledBackDevice.status, "Available");
    assert.equal(rolledBackDevice.activeLoan, null);
    assert.equal(unchangedRequest.status, "Pending");
    assert.equal(unchangedRequest.loanAgreement, null);
    assert.equal(
      await LoanAgreement.countDocuments({ request: requests[3]._id }),
      0
    );

    console.log("PASS: a failed approval rolls back the device reservation.");
    console.log("All four loan approval tests passed.");
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (safeToClean) {
        await LoanAgreement.deleteMany({
          device: { $in: deviceIds },
        });
        await LoanRequest.deleteMany({
          _id: { $in: requestIds },
        });
        await LoanDevice.deleteMany({
          _id: { $in: deviceIds },
        });
        await User.deleteMany({
          _id: { $in: userIds },
        });

        console.log("Temporary test records removed.");
      }
    } catch (error) {
      console.error("Test cleanup failed:", error.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
}

runTests();