const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../src/models/User");
const LoanDevice = require("../src/models/LoanDevice");
const LoanRequest = require("../src/models/LoanRequest");
const LoanAgreement = require("../src/models/LoanAgreement");
const app = require("../src/app");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const tag = crypto.randomBytes(6).toString("hex");
const roles = [
  "Manager", "Admin", "Customer", "Customer", "Technician",
  "Inventory Officer", "Delivery Staff", "Manager", "Customer",
];
const userIds = roles.map(() => new mongoose.Types.ObjectId());
const deviceIds = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
let server;
let safeToClean = false;
let passed = 0;

function pass(message) {
  passed += 1;
  console.log(`PASS: ${message}`);
}
function tokenFor(index, claimedRole = roles[index]) {
  return jwt.sign(
    { id: String(userIds[index]), role: claimedRole },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" }
  );
}

async function runTests() {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Run this script in development only.");
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "your_long_random_secret") {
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

    const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 12);
    await User.create(roles.map((role, index) => ({
      _id: userIds[index],
      fullName: `F4 Review API User ${index + 1}`,
      email: `f4-review-${tag}-${index}@example.test`,
      phone: "01000000000",
      password,
      role,
      authProvider: "local",
      isEmailVerified: index !== 8,
      isActive: index !== 7,
      acceptedTerms: true,
    })));
    await LoanDevice.create(deviceIds.map((_id, index) => ({
      _id,
      deviceCode: `F4-REVIEW-${tag}-${index}`,
      name: `F4 Review API Device ${index}`,
      category: "Laptop",
      brand: "Test",
      model: "Test model",
      condition: "Good",
      accessories: ["Charger"],
      status: "Available",
    })));

    await new Promise((resolve, reject) => {
      server = app.listen(0, "127.0.0.1");
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const root = "/api/loan-requests";
    const unusedId = String(new mongoose.Types.ObjectId());
    const manager = tokenFor(0);
    const admin = tokenFor(1);
    const customer = tokenFor(2);
    const otherCustomer = tokenFor(3);

    async function call(method, route, token, body) {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(`${baseUrl}${route}`, {
        method, headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json() };
    }
    async function assertReviewBlocked(token, expectedStatus) {
      for (const [method, route, body] of [
        ["GET", `${root}/manage`, undefined],
        ["POST", `${root}/${unusedId}/approve`, { lendingTerms: "Test terms" }],
        ["POST", `${root}/${unusedId}/reject`, { reason: "Test reason" }],
      ]) {
        const result = await call(method, route, token, body);
        assert.equal(result.status, expectedStatus, `${method} ${route}`);
      }
    }
    async function createRequest(deviceIndex, token) {
      const result = await call("POST", root, token, {
        deviceId: String(deviceIds[deviceIndex]),
        contactName: "F4 Review Test Customer",
        contactPhone: "01000000000",
        notes: "Review API test",
      });
      assert.equal(result.status, 201);
      return result.data.request;
    }

    await assertReviewBlocked(undefined, 401);
    await assertReviewBlocked("invalid-token", 401);
    pass("review listing, approval and rejection require a valid login token.");
    for (const index of [2, 3, 4, 5, 6]) {
      await assertReviewBlocked(tokenFor(index), 403);
    }
    pass("Customer and unrelated employee roles cannot review loan requests.");
    await assertReviewBlocked(tokenFor(2, "Admin"), 403);
    await assertReviewBlocked(tokenFor(7), 403);
    pass("forged role claims and deactivated reviewers are blocked.");

    const first = await createRequest(0, customer);
    const competitor = await createRequest(0, otherCustomer);
    const rejectFirst = await createRequest(1, customer);
    const rejectSecond = await createRequest(1, otherCustomer);
    const adminRequest = await createRequest(2, otherCustomer);
    assert.equal(String(first.customer), String(userIds[2]));
    pass("verified customers can still submit their own loan requests.");

    let result = await call("POST", root, tokenFor(8), {
      deviceId: String(deviceIds[2]),
      contactName: "Unverified customer",
      contactPhone: "01000000000",
    });
    assert.equal(result.status, 403);
    for (const token of [manager, admin]) {
      result = await call("POST", root, token, {
        deviceId: String(deviceIds[2]), contactName: "Wrong role", contactPhone: "01000000000",
      });
      assert.equal(result.status, 403);
      result = await call("GET", `${root}/mine`, token);
      assert.equal(result.status, 403);
    }
    pass("customer endpoints still enforce Customer role and email verification.");

    for (const token of [manager, admin, tokenFor(0, "Customer")]) {
      result = await call("GET", `${root}/manage?limit=100`, token);
      assert.equal(result.status, 200);
      assert.ok(result.data.requests.some((request) => request._id === first._id));
      assert.ok(result.data.requests.some((request) => request._id === adminRequest._id));
      const listed = result.data.requests.find((request) => request._id === first._id);
      assert.equal(listed.customer.email, `f4-review-${tag}-2@example.test`);
      assert.equal(listed.customer.password, undefined);
      assert.equal(listed.device._id, String(deviceIds[0]));
    }
    pass("Manager/Admin can list requests; only selected customer fields are exposed.");

    for (const query of ["page=0", "limit=101", "page=1.5", "status=Invalid", "status=Pending&status=Rejected"]) {
      result = await call("GET", `${root}/manage?${query}`, manager);
      assert.equal(result.status, 400);
    }
    result = await call("GET", `${root}/manage?limit=1`, manager);
    assert.equal(result.status, 200);
    assert.equal(result.data.count, 1);
    assert.ok(result.data.total >= 5);
    pass("review listing validates pagination and status filters.");

    for (const body of [{}, { lendingTerms: " " }, { lendingTerms: "x".repeat(4001) },
      { lendingTerms: "Valid terms", actorId: String(userIds[1]) }]) {
      result = await call("POST", `${root}/${first._id}/approve`, manager, body);
      assert.equal(result.status, 400);
    }
    assert.equal((await LoanRequest.findById(first._id)).status, "Pending");
    assert.equal((await LoanDevice.findById(deviceIds[0])).status, "Available");
    pass("invalid terms and supplied reviewer IDs cannot approve or reserve a device.");

    result = await call("POST", `${root}/${first._id}/approve`, manager, {
      lendingTerms: " Return the device and charger by the agreed due date. ",
    });
    assert.equal(result.status, 200);
    const agreement = result.data.agreement;
    assert.equal(agreement.status, "Reserved");
    assert.equal(agreement.customer, String(userIds[2]));
    assert.equal(agreement.approvedBy, String(userIds[0]));
    assert.equal(agreement.lendingTerms, "Return the device and charger by the agreed due date.");
    const approved = await LoanRequest.findById(first._id);
    const reservedDevice = await LoanDevice.findById(deviceIds[0]);
    assert.equal(approved.status, "Approved");
    assert.equal(String(approved.reviewedBy), String(userIds[0]));
    assert.equal(String(approved.loanAgreement), agreement._id);
    assert.equal(reservedDevice.status, "Reserved");
    assert.equal(String(reservedDevice.activeLoan), agreement._id);
    pass("Manager approval records the authenticated reviewer and reserves the correct device.");

    for (const id of [first._id, competitor._id]) {
      result = await call("POST", `${root}/${id}/approve`, admin, { lendingTerms: "Other terms" });
      assert.equal(result.status, 409);
    }
    assert.equal(await LoanAgreement.countDocuments({ device: deviceIds[0] }), 1);
    assert.equal((await LoanRequest.findById(competitor._id)).status, "Pending");
    pass("repeat and overlapping approvals cannot create another agreement.");

    result = await call("POST", `${root}/${adminRequest._id}/approve`, admin, { lendingTerms: "Admin terms" });
    assert.equal(result.status, 200);
    assert.equal(result.data.agreement.approvedBy, String(userIds[1]));
    pass("Admin can approve requests using the same reservation service.");

    for (const body of [{}, { reason: " " }, { reason: "x".repeat(1001) },
      { reason: "Valid reason", actorId: String(userIds[0]) }]) {
      result = await call("POST", `${root}/${rejectFirst._id}/reject`, admin, body);
      assert.equal(result.status, 400);
    }
    assert.equal((await LoanRequest.findById(rejectFirst._id)).status, "Pending");
    pass("rejection requires a valid reason and rejects supplied reviewer IDs.");

    for (const [request, token, reviewerIndex] of [[rejectFirst, manager, 0], [rejectSecond, admin, 1]]) {
      result = await call("POST", `${root}/${request._id}/reject`, token, { reason: " Not suitable for this request. " });
      assert.equal(result.status, 200);
      assert.equal(result.data.request.status, "Rejected");
      assert.equal(result.data.request.reviewedBy, String(userIds[reviewerIndex]));
      assert.equal(result.data.request.decisionReason, "Not suitable for this request.");
    }
    const unreserved = await LoanDevice.findById(deviceIds[1]);
    assert.equal(unreserved.status, "Available");
    assert.equal(unreserved.activeLoan, null);
    assert.equal(await LoanAgreement.countDocuments({ device: deviceIds[1] }), 0);
    pass("Manager/Admin rejection records the decision without reserving the device.");

    result = await call("POST", `${root}/${rejectFirst._id}/reject`, manager, { reason: "Repeated" });
    assert.equal(result.status, 409);
    result = await call("POST", `${root}/${first._id}/reject`, manager, { reason: "Already approved" });
    assert.equal(result.status, 409);
    pass("reviewed requests cannot be rejected again or have approval overwritten.");

    for (const action of ["approve", "reject"]) {
      result = await call("POST", `${root}/invalid-id/${action}`, manager,
        action === "approve" ? { lendingTerms: "Terms" } : { reason: "Reason" });
      assert.equal(result.status, 400);
    }
    result = await call("POST", `${root}/${unusedId}/approve`, manager, { lendingTerms: "Terms" });
    assert.equal(result.status, 404);
    pass("malformed request IDs and missing approval targets are rejected.");

    result = await call("GET", `${root}/manage?status=Rejected&limit=100`, manager);
    assert.equal(result.status, 200);
    assert.ok(result.data.requests.some((request) => request._id === rejectFirst._id));
    assert.ok(result.data.requests.every((request) => request.status === "Rejected"));
    result = await call("GET", `${root}/manage?status=All&limit=100`, admin);
    assert.equal(result.status, 200);
    for (const id of [first._id, competitor._id, rejectFirst._id, rejectSecond._id, adminRequest._id]) {
      assert.ok(result.data.requests.some((request) => request._id === id));
    }
    pass("reviewers can filter rejected requests and view decision history.");

    for (const [token, index, ownedId, forbiddenId] of [
      [customer, 2, first._id, adminRequest._id],
      [otherCustomer, 3, adminRequest._id, first._id],
    ]) {
      result = await call("GET", `${root}/mine?customer=${userIds[index === 2 ? 3 : 2]}`, token);
      assert.equal(result.status, 200);
      assert.ok(result.data.requests.some((request) => request._id === ownedId));
      assert.ok(!result.data.requests.some((request) => request._id === forbiddenId));
      assert.ok(result.data.requests.every((request) => request.customer === String(userIds[index])));
    }
    pass("customer request history remains restricted to its authenticated owner.");

    result = await call("GET", "/api/loan-agreements/mine", customer);
    assert.equal(result.status, 200);
    assert.ok(result.data.agreements.some((item) => item._id === agreement._id));
    pass("approval appears in the correct customer's agreement history.");

    console.log(`All ${passed} loan review API tests passed.`);
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
      if (safeToClean) {
        await LoanAgreement.deleteMany({ device: { $in: deviceIds } });
        await LoanRequest.deleteMany({ customer: { $in: userIds } });
        await LoanDevice.deleteMany({ _id: { $in: deviceIds } });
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
