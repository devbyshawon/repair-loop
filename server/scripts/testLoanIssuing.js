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
} = require("../src/services/loanApprovalService");

const {
  issueLoanDevice,
} = require("../src/services/loanLifecycleService");

const TEST_DATABASE = "repairloop_yeana_f4_tests";

const customerId = new mongoose.Types.ObjectId();
const staffId = new mongoose.Types.ObjectId();
const deviceId = new mongoose.Types.ObjectId();
const requestId = new mongoose.Types.ObjectId();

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
      [customerId, staffId].map((_id, index) => ({
        _id,
        fullName: `F4 Issue Test User ${index + 1}`,
        email: `f4-issue-${tag}-${index}@example.test`,
        phone: "01000000000",
        password,
        role: index === 0 ? "Customer" : "Manager",
        authProvider: "local",
        isEmailVerified: true,
        acceptedTerms: true,
      }))
    );

    await LoanDevice.create({
      _id: deviceId,
      deviceCode: `F4-ISSUE-${tag}`,
      name: "F4 Issuing Test Laptop",
      category: "Laptop",
      brand: "Test",
      model: "Test model",
      condition: "Good",
      accessories: ["Charger"],
      status: "Available",
    });

    await LoanRequest.create({
      _id: requestId,
      customer: customerId,
      device: deviceId,
      contactName: "F4 Issue Test Customer",
      contactPhone: "01000000000",
    });

    const agreement = await approveLoanRequest({
      requestId,
      actorId: staffId,
      lendingTerms: "Return the device and charger by the due date.",
    });

    const futureDueDate = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const issue = (dueDate = futureDueDate) =>
      issueLoanDevice({
        agreementId: agreement._id,
        actorId: staffId,
        dueDate,
        handoverCondition: {
          condition: "Good",
          notes: "Screen and charger checked at handover.",
          accessories: ["Charger"],
        },
      });

    async function assertStillReserved() {
      const device = await LoanDevice.findById(deviceId);
      const loan = await LoanAgreement.findById(agreement._id);

      assert.equal(device.status, "Reserved");
      assert.equal(String(device.activeLoan), String(agreement._id));
      assert.equal(loan.status, "Reserved");
      assert.equal(loan.issuedAt, null);
      assert.equal(loan.dueDate, null);
      assert.equal(loan.handoverCondition, null);
    }

    const pastDueDate = new Date(
      Date.now() - 24 * 60 * 60 * 1000
    ).toISOString();

    await assert.rejects(
      () => issue(pastDueDate),
      (error) => error.statusCode === 400
    );

    await assertStillReserved();

    console.log("PASS: a past due date is rejected.");

    // Simulate agreement-save failure after the device status update.
    const originalSave = LoanAgreement.prototype.save;

    try {
      LoanAgreement.prototype.save = async function (...args) {
        if (
          String(this._id) === String(agreement._id) &&
          this.status === "Issued"
        ) {
          throw new Error("Intentional issue rollback test");
        }

        return originalSave.apply(this, args);
      };

      await assert.rejects(
        () => issue(),
        /Intentional issue rollback test/
      );
    } finally {
      LoanAgreement.prototype.save = originalSave;
    }

    await assertStillReserved();

    console.log("PASS: failed issuing rolls back both records.");

    const beforeIssue = Date.now();

    const results = await Promise.allSettled([
      issue(),
      issue(),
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

    const issuedLoan = await LoanAgreement.findById(agreement._id);
    const issuedDevice = await LoanDevice.findById(deviceId);

    assert.equal(issuedDevice.status, "Issued");
    assert.equal(
      String(issuedDevice.activeLoan),
      String(agreement._id)
    );
    assert.equal(issuedLoan.status, "Issued");
    assert.equal(String(issuedLoan.issuedBy), String(staffId));
    assert.ok(issuedLoan.issuedAt.getTime() >= beforeIssue);
    assert.equal(issuedLoan.dueDate.toISOString(), futureDueDate);
    assert.equal(issuedLoan.handoverCondition.condition, "Good");
    assert.equal(
      issuedLoan.handoverCondition.notes,
      "Screen and charger checked at handover."
    );
    assert.deepEqual(
      issuedLoan.handoverCondition.accessories.toObject(),
      ["Charger"]
    );

    console.log(
      "PASS: competing issue attempts issue once and save handover details."
    );

    await assert.rejects(
      () => issue(),
      (error) => error.statusCode === 409
    );

    const unchangedLoan = await LoanAgreement.findById(agreement._id);

    assert.equal(
      unchangedLoan.issuedAt.getTime(),
      issuedLoan.issuedAt.getTime()
    );

    console.log("PASS: an issued agreement cannot be issued again.");
    console.log("All four loan issuing tests passed.");
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (safeToClean) {
        await LoanAgreement.deleteMany({ device: deviceId });
        await LoanRequest.deleteMany({ _id: requestId });
        await LoanDevice.deleteMany({ _id: deviceId });
        await User.deleteMany({
          _id: { $in: [customerId, staffId] },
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