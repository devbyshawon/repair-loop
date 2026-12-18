const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const LoanAgreement = require("../src/models/LoanAgreement");

const {
  getLoanTiming,
  listOverdueLoans,
} = require("../src/services/loanOverdueService");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const referenceTime = new Date("2030-01-10T12:00:00.000Z");

const hoursFromReference = (hours) =>
  new Date(referenceTime.getTime() + hours * 60 * 60 * 1000);

const agreementIds = Array.from(
  { length: 8 },
  () => new mongoose.Types.ObjectId()
);

let safeToClean = false;
let passed = 0;

function pass(message) {
  passed += 1;
  console.log(`PASS: ${message}`);
}

async function runTests() {
  try {
    const issuedLoan = {
      status: "Issued",
      issuedAt: hoursFromReference(-48),
      dueDate: referenceTime,
      receivedAt: null,
      closedAt: null,
    };

    assert.equal(
      getLoanTiming(
        issuedLoan,
        new Date(referenceTime.getTime() - 1)
      ).isOverdue,
      false
    );

    assert.equal(
      getLoanTiming(issuedLoan, referenceTime).isOverdue,
      false
    );

    assert.equal(
      getLoanTiming(
        issuedLoan,
        new Date(referenceTime.getTime() + 1)
      ).isOverdue,
      true
    );

    pass("overdue begins only after the exact due time.");

    const returnRequested = {
      ...issuedLoan,
      status: "ReturnRequested",
      dueDate: hoursFromReference(-2),
    };

    assert.equal(
      getLoanTiming(returnRequested, referenceTime).isOverdue,
      true
    );

    pass("requesting a return does not stop overdue tracking.");

    for (const status of ["Reserved", "Cancelled"]) {
      assert.equal(
        getLoanTiming(
          {
            ...issuedLoan,
            status,
            dueDate: hoursFromReference(-2),
          },
          referenceTime
        ).isOverdue,
        false
      );
    }

    pass("reserved and cancelled loans are not outstanding overdue returns.");

    for (const status of ["AwaitingInspection", "Returned"]) {
      const timing = getLoanTiming(
        {
          ...issuedLoan,
          status,
          dueDate: hoursFromReference(-6),
          receivedAt: hoursFromReference(-2),
        },
        referenceTime
      );

      assert.equal(timing.isOverdue, false);
      assert.equal(timing.wasReturnedLate, true);
      assert.equal(timing.overdueSince, null);
    }

    pass("arrival stops outstanding overdue tracking and preserves late arrival.");

    assert.equal(
      getLoanTiming(
        { ...issuedLoan, dueDate: hoursFromReference(24) },
        referenceTime
      ).isOverdue,
      false
    );

    assert.equal(
      getLoanTiming(
        { ...issuedLoan, dueDate: null },
        referenceTime
      ).isOverdue,
      false
    );

    pass("future deadlines and missing deadlines are not marked overdue.");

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
    await LoanAgreement.init();

    // Date-query fixtures require agreement records only.
    const scenarios = [
      {
        status: "Issued",
        dueDate: hoursFromReference(-6),
      },
      {
        status: "ReturnRequested",
        dueDate: hoursFromReference(-2),
      },
      {
        status: "Issued",
        dueDate: hoursFromReference(24),
      },
      {
        status: "Reserved",
        issuedAt: null,
        dueDate: null,
      },
      {
        status: "AwaitingInspection",
        dueDate: hoursFromReference(-10),
        receivedAt: hoursFromReference(-1),
      },
      {
        status: "Returned",
        dueDate: hoursFromReference(-12),
        receivedAt: hoursFromReference(-6),
        closedAt: hoursFromReference(-5),
      },
      {
        status: "Cancelled",
        issuedAt: null,
        dueDate: null,
        closedAt: hoursFromReference(-1),
      },
      {
        status: "Issued",
        dueDate: referenceTime,
      },
    ];

    await LoanAgreement.create(
      scenarios.map((scenario, index) => ({
        _id: agreementIds[index],
        request: new mongoose.Types.ObjectId(),
        customer: new mongoose.Types.ObjectId(),
        device: new mongoose.Types.ObjectId(),
        approvedBy: new mongoose.Types.ObjectId(),
        lendingTerms: "Temporary overdue-query test.",
        issuedAt: hoursFromReference(-48),
        ...scenario,
      }))
    );

    const result = await listOverdueLoans({
      asOf: referenceTime,
    });

    assert.equal(result.total, 2);

    assert.deepEqual(
      result.agreements.map((agreement) => String(agreement._id)),
      [
        String(agreementIds[0]),
        String(agreementIds[1]),
      ]
    );

    assert.ok(
      result.agreements.every((agreement) => agreement.isOverdue)
    );

    pass("the database query returns only outstanding overdue loans.");

    const secondPage = await listOverdueLoans({
      asOf: referenceTime,
      page: 2,
      limit: 1,
    });

    assert.equal(secondPage.total, 2);
    assert.equal(secondPage.agreements.length, 1);
    assert.equal(
      String(secondPage.agreements[0]._id),
      String(agreementIds[1])
    );

    pass("pagination preserves deadline ordering and total count.");

    await assert.rejects(
      () => listOverdueLoans({ page: 0 }),
      (error) => error.statusCode === 400
    );

    await assert.rejects(
      () => listOverdueLoans({ asOf: "invalid-date" }),
      (error) => error.statusCode === 400
    );

    pass("invalid pagination and reference dates are rejected.");

    console.log(`All ${passed} overdue tests passed.`);
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (safeToClean) {
        await LoanAgreement.deleteMany({
          _id: { $in: agreementIds },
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