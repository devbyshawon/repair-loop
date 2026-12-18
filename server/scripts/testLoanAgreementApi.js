const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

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

const app = require("../src/app");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const newId = () => new mongoose.Types.ObjectId();

const userIds = [newId(), newId(), newId(), newId()];
const deviceId = newId();
const requestId = newId();

let server;
let safeToClean = false;
let passed = 0;

function pass(message) {
  passed += 1;
  console.log(`PASS: ${message}`);
}

function makeToken(userId, role = "Customer") {
  return jwt.sign(
    { id: String(userId), role },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" }
  );
}

async function runTests() {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Run this script in development only.");
    }

    if (
      !process.env.JWT_SECRET ||
      process.env.JWT_SECRET === "your_long_random_secret"
    ) {
      throw new Error("Configure JWT_SECRET before testing.");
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
        fullName: `F4 API Test User ${index + 1}`,
        email: `f4-api-${tag}-${index}@example.test`,
        phone: "01000000000",
        password,
        role: index === 2 ? "Admin" : "Customer",
        authProvider: "local",
        isEmailVerified: index !== 3,
        acceptedTerms: true,
      }))
    );

    await LoanDevice.create({
      _id: deviceId,
      deviceCode: `F4-API-${tag}`,
      name: "F4 API Test Laptop",
      category: "Laptop",
      brand: "Test",
      model: "Test model",
      condition: "Good",
      accessories: ["Charger"],
    });

    await LoanRequest.create({
      _id: requestId,
      customer: userIds[0],
      device: deviceId,
      contactName: "F4 API Test Customer",
      contactPhone: "01000000000",
    });

    const reserved = await approveLoanRequest({
      requestId,
      actorId: userIds[2],
      lendingTerms: "Return the device and charger by the due date.",
    });

    const issued = await issueLoanDevice({
      agreementId: reserved._id,
      actorId: userIds[2],
      dueDate: new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
      ).toISOString(),
      handoverCondition: {
        condition: "Good",
        notes: "Checked at handover.",
        accessories: ["Charger"],
      },
    });

    await new Promise((resolve, reject) => {
      server = app.listen(0, "127.0.0.1");
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function callApi(route, token, method = "GET") {
      const response = await fetch(`${baseUrl}${route}`, {
        method,
        headers: token
          ? { Authorization: `Bearer ${token}` }
          : {},
      });

      return {
        status: response.status,
        data: await response.json(),
      };
    }

    const mine = "/api/loan-agreements/mine";
    const returnRoute =
      `/api/loan-agreements/${issued._id}/return-request`;

    const customerToken = makeToken(userIds[0]);
    const otherCustomerToken = makeToken(userIds[1]);

    let result = await callApi(mine);
    assert.equal(result.status, 401);
    pass("requests without a login token are blocked.");

    result = await callApi(mine, "invalid-token");
    assert.equal(result.status, 401);
    pass("invalid login tokens are blocked.");

    // A Customer claim cannot override the Admin role stored in MongoDB.
    result = await callApi(mine, makeToken(userIds[2], "Customer"));
    assert.equal(result.status, 403);
    pass("the database role overrides the token's role claim.");

    result = await callApi(mine, makeToken(userIds[3]));
    assert.equal(result.status, 403);
    pass("unverified customers are blocked.");

    const ownerList = await callApi(mine, customerToken);
    const otherList = await callApi(
      `${mine}?customer=${userIds[0]}`,
      otherCustomerToken
    );

    assert.equal(ownerList.status, 200);
    assert.equal(ownerList.data.total, 1);
    assert.equal(ownerList.data.agreements[0].device.name, "F4 API Test Laptop");
    assert.equal(ownerList.data.agreements[0].status, "Issued");
    assert.equal(ownerList.data.agreements[0].isOverdue, false);

    assert.equal(otherList.status, 200);
    assert.equal(otherList.data.total, 0);
    assert.equal(otherList.data.agreements.length, 0);

    pass("customers see only their own agreements.");

    result = await callApi(returnRoute, otherCustomerToken, "POST");
    assert.equal(result.status, 404);

    const unchanged = await LoanAgreement.findById(issued._id);
    assert.equal(unchanged.status, "Issued");

    pass("another customer cannot request the owner's return.");

    result = await callApi(`${mine}?page=0`, customerToken);
    assert.equal(result.status, 400);
    pass("invalid pagination is rejected.");

    result = await callApi(returnRoute, customerToken, "POST");
    assert.equal(result.status, 200);
    assert.equal(result.data.agreement.status, "ReturnRequested");
    assert.ok(result.data.agreement.returnRequestedAt);

    const deviceAfterRequest = await LoanDevice.findById(deviceId);
    assert.equal(deviceAfterRequest.status, "Issued");

    pass("the owner can request a return without freeing the device.");

    result = await callApi(returnRoute, customerToken, "POST");
    assert.equal(result.status, 409);
    pass("repeated return requests are blocked.");

    result = await callApi(
      "/api/loan-agreements/invalid-id/return-request",
      customerToken,
      "POST"
    );

    assert.equal(result.status, 400);
    pass("invalid agreement IDs are rejected.");

    console.log(`All ${passed} loan agreement API tests passed.`);
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => {
          server.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      }

      if (safeToClean) {
        await LoanAgreement.deleteMany({ device: deviceId });
        await LoanRequest.deleteMany({ _id: requestId });
        await LoanDevice.deleteMany({ _id: deviceId });
        await User.deleteMany({ _id: { $in: userIds } });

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