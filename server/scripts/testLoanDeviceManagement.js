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
  createLoanDevice,
  updateLoanDevice,
} = require("../src/services/loanDeviceManagementService");

const {
  approveLoanRequest,
} = require("../src/services/loanApprovalService");

const {
  issueLoanDevice,
} = require("../src/services/loanLifecycleService");

const {
  receiveLoanReturn,
} = require("../src/services/loanReturnService");

const {
  inspectLoanReturn,
} = require("../src/services/loanInspectionService");

const TEST_DATABASE = "repairloop_yeana_f4_tests";

const prefix =
  `F4-POOL-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;

const customerId = new mongoose.Types.ObjectId();
const staffId = new mongoose.Types.ObjectId();

const requestIds = [
  new mongoose.Types.ObjectId(),
  new mongoose.Types.ObjectId(),
];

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

    const password = await bcrypt.hash(
      crypto.randomBytes(24).toString("hex"),
      12
    );

    await User.create(
      [customerId, staffId].map((_id, index) => ({
        _id,
        fullName: `F4 Pool Test User ${index + 1}`,
        email: `${prefix.toLowerCase()}-${index}@example.test`,
        phone: "01000000000",
        password,
        role: index === 0 ? "Customer" : "Admin",
        authProvider: "local",
        isEmailVerified: true,
        acceptedTerms: true,
      }))
    );

    const details = {
      deviceCode: ` ${prefix.toLowerCase()}-main `,
      name: " F4 Pool Test Laptop ",
      category: "Laptop",
      brand: "Test",
      model: "Test model",
    };

    const device = await createLoanDevice({
      actorId: staffId,
      details,
    });

    assert.equal(device.deviceCode, `${prefix}-MAIN`);
    assert.equal(device.name, "F4 Pool Test Laptop");
    assert.equal(device.status, "Available");
    assert.equal(device.condition, "Good");
    assert.equal(device.activeLoan, null);
    assert.deepEqual(device.accessories, []);

    pass("creation normalizes details and sets safe defaults.");

    await assert.rejects(
      () => createLoanDevice({ actorId: staffId, details }),
      (error) => error.statusCode === 409
    );

    pass("duplicate device codes are rejected.");

    const edit = (changes) =>
      updateLoanDevice({
        deviceId: device._id,
        actorId: staffId,
        changes,
      });

    const updated = await edit({
      name: "Updated F4 Test Laptop",
      conditionNotes: " Checked and cleaned. ",
      accessories: [" Charger ", "Case"],
    });

    assert.equal(updated.name, "Updated F4 Test Laptop");
    assert.equal(updated.conditionNotes, "Checked and cleaned.");
    assert.deepEqual(updated.accessories, ["Charger", "Case"]);

    pass("available-device details and accessories can be edited.");

    let changed = await edit({ status: "Unavailable" });
    assert.equal(changed.status, "Unavailable");

    changed = await edit({ status: "Available" });
    assert.equal(changed.status, "Available");

    pass("manual availability can switch between Available and Unavailable.");

    for (const changes of [
      { category: "Invalid" },
      { status: "Issued" },
      { activeLoan: new mongoose.Types.ObjectId() },
      { accessories: [""] },
    ]) {
      await assert.rejects(
        () => edit(changes),
        (error) => error.statusCode === 400
      );
    }

    pass("invalid fields and manual lifecycle changes are rejected.");

    await LoanRequest.create({
      _id: requestIds[0],
      customer: customerId,
      device: device._id,
      contactName: "F4 Pool Test Customer",
      contactPhone: "01000000000",
    });

    const agreement = await approveLoanRequest({
      requestId: requestIds[0],
      actorId: staffId,
      lendingTerms: "Return the device and accessories by the due date.",
    });

    async function assertEditingBlocked(expectedStatus) {
      await assert.rejects(
        () =>
          edit({
            name: "This edit must be blocked",
            status: "Available",
          }),
        (error) => error.statusCode === 409
      );

      const unchanged = await LoanDevice.findById(device._id);

      assert.equal(unchanged.status, expectedStatus);
      assert.equal(unchanged.name, "Updated F4 Test Laptop");
      assert.equal(
        String(unchanged.activeLoan),
        String(agreement._id)
      );
    }

    await assertEditingBlocked("Reserved");

    pass("reserved devices cannot be edited or manually released.");

    const conditionRecord = {
      condition: "Good",
      notes: "Device and accessories checked.",
      accessories: ["Charger", "Case"],
    };

    await issueLoanDevice({
      agreementId: agreement._id,
      actorId: staffId,
      dueDate: new Date(
        Date.now() + 24 * 60 * 60 * 1000
      ).toISOString(),
      handoverCondition: conditionRecord,
    });

    await assertEditingBlocked("Issued");

    pass("issued devices cannot be edited or manually released.");

    await receiveLoanReturn({
      agreementId: agreement._id,
      actorId: staffId,
    });

    await assertEditingBlocked("AwaitingInspection");

    pass("devices awaiting inspection cannot be manually released.");

    await inspectLoanReturn({
      agreementId: agreement._id,
      actorId: staffId,
      accepted: true,
      returnCondition: conditionRecord,
      discrepancies: "",
    });

    changed = await edit({
      name: "Ready for another loan",
    });

    assert.equal(changed.name, "Ready for another loan");
    assert.equal(changed.status, "Available");

    pass("pool editing becomes available after an accepted return.");

    const raceDevice = await createLoanDevice({
      actorId: staffId,
      details: {
        ...details,
        deviceCode: `${prefix}-RACE`,
      },
    });

    await assert.rejects(
      () =>
        edit({
          deviceCode: raceDevice.deviceCode,
        }),
      (error) => error.statusCode === 409
    );

    pass("editing cannot duplicate another device's code.");

    await LoanRequest.create({
      _id: requestIds[1],
      customer: customerId,
      device: raceDevice._id,
      contactName: "F4 Pool Test Customer",
      contactPhone: "01000000000",
    });

    const race = await Promise.allSettled([
      updateLoanDevice({
        deviceId: raceDevice._id,
        actorId: staffId,
        changes: {
          status: "Unavailable",
        },
      }),

      approveLoanRequest({
        requestId: requestIds[1],
        actorId: staffId,
        lendingTerms: "Concurrent availability test.",
      }),
    ]);

    assert.equal(
      race.filter((result) => result.status === "fulfilled").length,
      1
    );

    const failed = race.find(
      (result) => result.status === "rejected"
    );

    assert.equal(failed.reason.statusCode, 409);

    const finalDevice = await LoanDevice.findById(raceDevice._id);
    const finalRequest = await LoanRequest.findById(requestIds[1]);

    if (finalDevice.status === "Reserved") {
      assert.ok(finalDevice.activeLoan);
      assert.equal(finalRequest.status, "Approved");

      assert.equal(
        String(finalRequest.loanAgreement),
        String(finalDevice.activeLoan)
      );

      assert.equal(
        await LoanAgreement.countDocuments({
          device: raceDevice._id,
        }),
        1
      );
    } else {
      assert.equal(finalDevice.status, "Unavailable");
      assert.equal(finalDevice.activeLoan, null);
      assert.equal(finalRequest.status, "Pending");

      assert.equal(
        await LoanAgreement.countDocuments({
          device: raceDevice._id,
        }),
        0
      );
    }

    pass("availability changes cannot race past a loan reservation.");

    console.log(
      `All ${passed} loan-device management tests passed.`
    );
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (safeToClean) {
        const testDevices = await LoanDevice.find({
          deviceCode: {
            $regex: `^${prefix}-`,
            $options: "i",
          },
        }).select("_id");

        const ids = testDevices.map((device) => device._id);

        await LoanAgreement.deleteMany({
          device: { $in: ids },
        });

        await LoanRequest.deleteMany({
          _id: { $in: requestIds },
        });

        await LoanDevice.deleteMany({
          _id: { $in: ids },
        });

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