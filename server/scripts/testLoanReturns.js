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

const {
  requestLoanReturn,
  receiveLoanReturn,
} = require("../src/services/loanReturnService");

const {
  inspectLoanReturn,
} = require("../src/services/loanInspectionService");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const newId = () => new mongoose.Types.ObjectId();

const customerId = newId();
const otherCustomerId = newId();
const staffId = newId();

const deviceIds = [newId(), newId()];
const requestIds = [newId(), newId(), newId()];

let safeToClean = false;
let passed = 0;

function pass(message) {
  passed += 1;
  console.log(`PASS: ${message}`);
}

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
      [customerId, otherCustomerId, staffId].map((_id, index) => ({
        _id,
        fullName: `F4 Return Test User ${index + 1}`,
        email: `f4-return-${tag}-${index}@example.test`,
        phone: "01000000000",
        password,
        role: index === 2 ? "Manager" : "Customer",
        authProvider: "local",
        isEmailVerified: true,
        acceptedTerms: true,
      }))
    );

    const agreements = [];
    const handover = {
      condition: "Good",
      notes: "Device and charger checked.",
      accessories: ["Charger"],
    };

    for (let index = 0; index < 2; index += 1) {
      await LoanDevice.create({
        _id: deviceIds[index],
        deviceCode: `F4-RETURN-${tag}-${index}`,
        name: `F4 Return Test Laptop ${index + 1}`,
        category: "Laptop",
        brand: "Test",
        model: "Test model",
        condition: "Good",
        accessories: ["Charger"],
      });

      await LoanRequest.create({
        _id: requestIds[index],
        customer: customerId,
        device: deviceIds[index],
        contactName: "F4 Return Test Customer",
        contactPhone: "01000000000",
      });

      const reserved = await approveLoanRequest({
        requestId: requestIds[index],
        actorId: staffId,
        lendingTerms: "Return the device and charger by the due date.",
      });

      const issued = await issueLoanDevice({
        agreementId: reserved._id,
        actorId: staffId,
        dueDate: new Date(
          Date.now() + 7 * 24 * 60 * 60 * 1000
        ).toISOString(),
        handoverCondition: handover,
      });

      agreements.push(issued);
    }

    const agreementId = agreements[0]._id;

    const acceptReturn = () =>
      inspectLoanReturn({
        agreementId,
        actorId: staffId,
        accepted: true,
        returnCondition: handover,
        discrepancies: "",
      });

    async function assertAwaitingInspection() {
      const device = await LoanDevice.findById(deviceIds[0]);
      const agreement = await LoanAgreement.findById(agreementId);

      assert.equal(device.status, "AwaitingInspection");
      assert.equal(String(device.activeLoan), String(agreementId));
      assert.equal(agreement.status, "AwaitingInspection");
      assert.equal(agreement.closedAt, null);
    }

    await assert.rejects(
      () =>
        requestLoanReturn({
          agreementId,
          customerId: otherCustomerId,
        }),
      (error) => error.statusCode === 404
    );

    pass("another customer cannot request this loan's return.");

    await assert.rejects(
      () => acceptReturn(),
      (error) => error.statusCode === 409
    );

    pass("inspection is blocked before arrival at the centre.");

    const requested = await requestLoanReturn({
      agreementId,
      customerId,
    });

    assert.equal(requested.status, "ReturnRequested");
    assert.ok(requested.returnRequestedAt);

    const stillIssued = await LoanDevice.findById(deviceIds[0]);
    assert.equal(stillIssued.status, "Issued");

    pass("a return request records the date without freeing the device.");

    const receipts = await Promise.allSettled([
      receiveLoanReturn({ agreementId, actorId: staffId }),
      receiveLoanReturn({ agreementId, actorId: staffId }),
    ]);

    assert.equal(
      receipts.filter((result) => result.status === "fulfilled").length,
      1
    );

    const failedReceipt = receipts.find(
      (result) => result.status === "rejected"
    );

    assert.equal(failedReceipt.reason.statusCode, 409);

    await assertAwaitingInspection();

    pass("arrival is recorded once and availability stays blocked.");

    const directReturn = await receiveLoanReturn({
      agreementId: agreements[1]._id,
      actorId: staffId,
    });

    assert.equal(directReturn.status, "AwaitingInspection");
    assert.equal(directReturn.returnRequestedAt, null);

    pass("staff can receive a direct return without a prior return request.");

    const unaccepted = await inspectLoanReturn({
      agreementId,
      actorId: staffId,
      accepted: false,
      returnCondition: {
        condition: "Fair",
        notes: "Charger missing; additional scratches found.",
        accessories: [],
      },
      discrepancies: "Missing charger and additional scratches.",
    });

    await assertAwaitingInspection();
    assert.equal(unaccepted.inspectionHistory.length, 1);
    assert.equal(unaccepted.inspectionHistory[0].accepted, false);

    pass("an unaccepted inspection records discrepancies and keeps the loan open.");

    await assert.rejects(
      () =>
        inspectLoanReturn({
          agreementId,
          actorId: staffId,
          accepted: true,
          returnCondition: {
            condition: "Fair",
            notes: "Charger missing.",
            accessories: [],
          },
          discrepancies: "",
        }),
      (error) => error.statusCode === 400
    );

    pass("condition or accessory differences require discrepancy notes.");

    const originalSave = LoanAgreement.prototype.save;

    try {
      LoanAgreement.prototype.save = async function (...args) {
        if (
          String(this._id) === String(agreementId) &&
          this.status === "Returned"
        ) {
          throw new Error("Intentional acceptance rollback test");
        }

        return originalSave.apply(this, args);
      };

      await assert.rejects(
        () => acceptReturn(),
        /Intentional acceptance rollback test/
      );
    } finally {
      LoanAgreement.prototype.save = originalSave;
    }

    await assertAwaitingInspection();

    const afterRollback = await LoanDevice.findById(deviceIds[0]);
    assert.equal(afterRollback.condition, "Fair");
    assert.equal(afterRollback.accessories.length, 0);

    pass("failed acceptance rolls back availability and condition changes.");

    const acceptances = await Promise.allSettled([
      acceptReturn(),
      acceptReturn(),
    ]);

    assert.equal(
      acceptances.filter((result) => result.status === "fulfilled").length,
      1
    );

    const failedAcceptance = acceptances.find(
      (result) => result.status === "rejected"
    );

    assert.equal(failedAcceptance.reason.statusCode, 409);

    const returnedDevice = await LoanDevice.findById(deviceIds[0]);
    const closedAgreement = await LoanAgreement.findById(agreementId);

    assert.equal(returnedDevice.status, "Available");
    assert.equal(returnedDevice.activeLoan, null);
    assert.equal(returnedDevice.condition, "Good");
    assert.deepEqual(returnedDevice.accessories.toObject(), ["Charger"]);

    assert.equal(closedAgreement.status, "Returned");
    assert.ok(closedAgreement.closedAt);
    assert.equal(closedAgreement.inspectionHistory.length, 2);
    assert.equal(closedAgreement.inspectionHistory[0].accepted, false);
    assert.equal(closedAgreement.inspectionHistory[1].accepted, true);
    assert.equal(
      closedAgreement.inspectionHistory[0].discrepancies,
      "Missing charger and additional scratches."
    );

    pass("acceptance closes the loan once and preserves inspection history.");

    await LoanRequest.create({
      _id: requestIds[2],
      customer: customerId,
      device: deviceIds[0],
      contactName: "F4 Return Test Customer",
      contactPhone: "01000000000",
    });

    const nextAgreement = await approveLoanRequest({
      requestId: requestIds[2],
      actorId: staffId,
      lendingTerms: "New loan after accepted return.",
    });

    assert.equal(nextAgreement.status, "Reserved");

    pass("an accepted return allows the device to be loaned again.");

    console.log(`All ${passed} loan return tests passed.`);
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
          _id: { $in: [customerId, otherCustomerId, staffId] },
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
