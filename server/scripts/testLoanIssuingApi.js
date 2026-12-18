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
const { approveLoanRequest } = require("../src/services/loanApprovalService");
const { receiveLoanReturn } = require("../src/services/loanReturnService");
const app = require("../src/app");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const tag = crypto.randomBytes(6).toString("hex");
const roles = ["Manager", "Admin", "Customer", "Customer", "Technician", "Inventory Officer", "Delivery Staff", "Manager"];
const userIds = roles.map(() => new mongoose.Types.ObjectId());
const deviceIds = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
const requestIds = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
let server;
let safeToClean = false;
let passed = 0;

function pass(message) { passed += 1; console.log(`PASS: ${message}`); }
function tokenFor(index, claimedRole = roles[index]) {
  return jwt.sign({ id: String(userIds[index]), role: claimedRole }, process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" });
}

async function runTests() {
  try {
    if (process.env.NODE_ENV !== "development") throw new Error("Run this script in development only.");
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "your_long_random_secret") {
      throw new Error("Configure JWT_SECRET before testing.");
    }
    const uri = new URL(process.env.MONGO_URI);
    if (!["", "/", "/repairloop_yeana_dev"].includes(uri.pathname)) {
      throw new Error("Unexpected MongoDB URI database path. Refusing to run tests.");
    }
    uri.pathname = `/${TEST_DATABASE}`;
    await mongoose.connect(uri.toString());
    if (mongoose.connection.name !== TEST_DATABASE) throw new Error("Unexpected test database.");
    safeToClean = true;
    await User.init(); await LoanDevice.init(); await LoanRequest.init(); await LoanAgreement.init();

    const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 12);
    await User.create(roles.map((role, index) => ({
      _id: userIds[index], fullName: `F4 Issue API User ${index + 1}`,
      email: `f4-issue-api-${tag}-${index}@example.test`, phone: "01000000000", password,
      role, authProvider: "local", isEmailVerified: true, isActive: index !== 7, acceptedTerms: true,
    })));
    await LoanDevice.create(deviceIds.map((_id, index) => ({
      _id, deviceCode: `F4-ISSUE-API-${tag}-${index}`, name: `F4 Issue API Device ${index}`,
      category: "Laptop", brand: "Test", model: "Test model", condition: "Good", accessories: ["Charger"],
    })));
    await LoanRequest.create(requestIds.map((_id, index) => ({
      _id, customer: userIds[index === 1 ? 3 : 2], device: deviceIds[index],
      contactName: "F4 Issue API Customer", contactPhone: "01000000000",
    })));
    const agreements = [];
    for (const requestId of requestIds) {
      agreements.push(await approveLoanRequest({ requestId, actorId: userIds[0], lendingTerms: "Return the device and charger by the agreed due date." }));
    }

    await new Promise((resolve, reject) => {
      server = app.listen(0, "127.0.0.1"); server.once("listening", resolve); server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const root = "/api/loan-agreements";
    const manager = tokenFor(0), admin = tokenFor(1), customer = tokenFor(2);
    const futureDueDate = new Date(Date.now() + 7 * 86400000).toISOString();
    const validIssue = () => ({
      dueDate: futureDueDate,
      handoverCondition: { condition: "Good", notes: " Checked at handover. ", accessories: [" Charger "] },
    });
    async function call(method, route, token, body) {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(`${baseUrl}${route}`, {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json() };
    }
    async function assertBlocked(token, expectedStatus) {
      let result = await call("GET", `${root}/manage`, token);
      assert.equal(result.status, expectedStatus);
      result = await call("POST", `${root}/${agreements[0]._id}/issue`, token, validIssue());
      assert.equal(result.status, expectedStatus);
    }
    async function assertReserved(index) {
      const agreement = await LoanAgreement.findById(agreements[index]._id);
      const device = await LoanDevice.findById(deviceIds[index]);
      assert.equal(agreement.status, "Reserved"); assert.equal(agreement.issuedAt, null);
      assert.equal(agreement.dueDate, null); assert.equal(device.status, "Reserved");
    }

    await assertBlocked(undefined, 401); await assertBlocked("invalid-token", 401);
    pass("agreement management and issuing require valid authentication.");
    for (const index of [2, 3, 4, 5, 6]) await assertBlocked(tokenFor(index), 403);
    pass("Customer and unrelated employee roles cannot manage or issue loans.");
    await assertBlocked(tokenFor(2, "Admin"), 403); await assertBlocked(tokenFor(7), 403);
    await assertReserved(0);
    pass("forged role claims and deactivated reviewers cannot change reservations.");

    for (const token of [manager, admin, tokenFor(0, "Customer")]) {
      const result = await call("GET", `${root}/manage?limit=100`, token);
      assert.equal(result.status, 200);
      const row = result.data.agreements.find((agreement) => agreement._id === String(agreements[0]._id));
      assert.ok(row); assert.equal(row.status, "Reserved"); assert.equal(row.isOverdue, false);
      assert.equal(row.device._id, String(deviceIds[0])); assert.equal(row.customer._id, String(userIds[2]));
      assert.equal(row.customer.password, undefined); assert.equal(row.request.contactPhone, "01000000000");
    }
    pass("Manager/Admin can list reserved loans with selected customer, request and device details.");

    for (const query of ["page=0", "limit=101", "page=1.5", "status=Invalid", "status=Issued&status=Reserved"]) {
      const result = await call("GET", `${root}/manage?${query}`, manager); assert.equal(result.status, 400);
    }
    let result = await call("GET", `${root}/manage?limit=1`, manager);
    assert.equal(result.status, 200); assert.equal(result.data.count, 1); assert.ok(result.data.total >= 3);
    pass("staff listing validates pagination and status filters.");

    const badBodies = [
      {},
      { ...validIssue(), dueDate: "not-a-date" },
      { ...validIssue(), dueDate: new Date(Date.now() - 86400000).toISOString() },
      { ...validIssue(), handoverCondition: { condition: "Broken", accessories: [] } },
      { ...validIssue(), handoverCondition: { condition: "Good", notes: "x".repeat(2001), accessories: [] } },
      { ...validIssue(), handoverCondition: { condition: "Good", accessories: [""] } },
      { ...validIssue(), actorId: String(userIds[1]) },
      { ...validIssue(), issuedAt: new Date().toISOString() },
    ];
    for (const body of badBodies) {
      result = await call("POST", `${root}/${agreements[0]._id}/issue`, manager, body);
      assert.equal(result.status, 400);
    }
    await assertReserved(0);
    pass("invalid dates, conditions and supplied actor/issue-time fields are rejected without issuing.");

    result = await call("POST", `${root}/invalid-id/issue`, manager, validIssue()); assert.equal(result.status, 400);
    result = await call("POST", `${root}/${new mongoose.Types.ObjectId()}/issue`, manager, validIssue()); assert.equal(result.status, 404);
    pass("malformed and missing agreement IDs are rejected.");

    await LoanRequest.updateOne({ _id: requestIds[0] }, { $set: { loanAgreement: new mongoose.Types.ObjectId() } });
    result = await call("POST", `${root}/${agreements[0]._id}/issue`, manager, validIssue());
    assert.equal(result.status, 409); await assertReserved(0);
    await LoanRequest.updateOne({ _id: requestIds[0] }, { $set: { loanAgreement: agreements[0]._id } });
    pass("an agreement must match its approved request before issuing.");

    await LoanDevice.updateOne({ _id: deviceIds[1] }, { $set: { activeLoan: new mongoose.Types.ObjectId() } });
    result = await call("POST", `${root}/${agreements[1]._id}/issue`, admin, validIssue());
    assert.equal(result.status, 409); await assertReserved(1);
    await LoanDevice.updateOne({ _id: deviceIds[1] }, { $set: { activeLoan: agreements[1]._id } });
    pass("a device reserved under another agreement cannot be issued.");

    const beforeIssue = Date.now();
    result = await call("POST", `${root}/${agreements[0]._id}/issue`, manager, validIssue());
    assert.equal(result.status, 200);
    assert.equal(result.data.agreement.status, "Issued");
    assert.equal(result.data.agreement.issuedBy, String(userIds[0]));
    assert.equal(result.data.agreement.dueDate, futureDueDate);
    assert.ok(new Date(result.data.agreement.issuedAt).getTime() >= beforeIssue);
    assert.deepEqual(result.data.agreement.handoverCondition.accessories, ["Charger"]);
    assert.equal(result.data.agreement.handoverCondition.notes, "Checked at handover.");
    assert.equal(result.data.agreement.isOverdue, false);
    const originalIssuedAt = result.data.agreement.issuedAt;
    const issuedDevice = await LoanDevice.findById(deviceIds[0]);
    assert.equal(issuedDevice.status, "Issued");
    assert.equal(String(issuedDevice.activeLoan), String(agreements[0]._id));
    pass("Manager issuing records server issue time, authenticated actor, due date and handover condition.");

    result = await call("POST", `${root}/${agreements[1]._id}/issue`, admin, validIssue());
    assert.equal(result.status, 200); assert.equal(result.data.agreement.issuedBy, String(userIds[1]));
    pass("Admin can issue a correctly reserved agreement.");

    result = await call("POST", `${root}/${agreements[0]._id}/issue`, admin, validIssue());
    assert.equal(result.status, 409);
    assert.equal((await LoanAgreement.findById(agreements[0]._id)).issuedAt.toISOString(), originalIssuedAt);
    pass("repeated issuing cannot overwrite the original issue record.");

    result = await call("GET", `${root}/manage?status=Issued&limit=100`, manager);
    assert.equal(result.status, 200);
    assert.ok(result.data.agreements.some((agreement) => agreement._id === String(agreements[0]._id)));
    assert.ok(result.data.agreements.every((agreement) => agreement.status === "Issued"));
    result = await call("GET", `${root}/mine`, customer);
    assert.equal(result.status, 200);
    const owned = result.data.agreements.find((agreement) => agreement._id === String(agreements[0]._id));
    assert.equal(owned.status, "Issued"); assert.equal(owned.dueDate, futureDueDate);
    assert.ok(!result.data.agreements.some((agreement) => agreement._id === String(agreements[1]._id)));
    pass("issued details appear in staff filters and only the owning customer's history.");

    result = await call("POST", `${root}/${agreements[2]._id}/issue`, manager, validIssue());
    assert.equal(result.status, 200);
    // Backdate only this isolated test fixture to exercise overdue behavior without waiting.
    const pastDueDate = new Date(Date.now() - 86400000);
    await LoanAgreement.updateOne({ _id: agreements[2]._id }, { $set: {
      issuedAt: new Date(Date.now() - 2 * 86400000), dueDate: pastDueDate,
    } });
    result = await call("GET", `${root}/manage?status=Overdue&limit=100`, admin);
    assert.equal(result.status, 200);
    let overdue = result.data.agreements.find((agreement) => agreement._id === String(agreements[2]._id));
    assert.ok(overdue); assert.equal(overdue.isOverdue, true);
    assert.equal(overdue.overdueSince, pastDueDate.toISOString());
    assert.equal(overdue.device._id, String(deviceIds[2]));
    assert.equal(overdue.customer._id, String(userIds[2]));
    assert.ok(!result.data.agreements.some((agreement) => agreement._id === String(agreements[0]._id)));
    pass("the overdue filter reuses existing timing rules and populates relevant staff details.");

    result = await call("POST", `${root}/${agreements[2]._id}/return-request`, customer);
    assert.equal(result.status, 200);
    result = await call("GET", `${root}/manage?status=Overdue&limit=100`, manager);
    assert.equal(result.status, 200);
    overdue = result.data.agreements.find((agreement) => agreement._id === String(agreements[2]._id));
    assert.ok(overdue); assert.equal(overdue.status, "ReturnRequested"); assert.equal(overdue.isOverdue, true);
    pass("a return request does not remove an overdue loan before physical receipt.");

    await receiveLoanReturn({ agreementId: agreements[2]._id, actorId: userIds[0] });
    result = await call("GET", `${root}/manage?status=Overdue&limit=100`, manager);
    assert.equal(result.status, 200);
    assert.ok(!result.data.agreements.some((agreement) => agreement._id === String(agreements[2]._id)));
    result = await call("GET", `${root}/manage?status=AwaitingInspection&limit=100`, admin);
    assert.equal(result.status, 200);
    const received = result.data.agreements.find((agreement) => agreement._id === String(agreements[2]._id));
    assert.ok(received); assert.equal(received.isOverdue, false); assert.equal(received.wasReturnedLate, true);
    pass("physical receipt ends current overdue status while preserving the late-return flag.");

    await User.updateOne({ _id: userIds[0] }, { $set: { role: "Customer" } });
    await assertBlocked(manager, 403);
    pass("database role changes immediately block an existing management token.");

    console.log(`All ${passed} loan issuing API tests passed.`);
  } catch (error) {
    console.error("TEST FAILED:", error.message); process.exitCode = 1;
  } finally {
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
      if (safeToClean) {
        await LoanAgreement.deleteMany({ device: { $in: deviceIds } });
        await LoanRequest.deleteMany({ _id: { $in: requestIds } });
        await LoanDevice.deleteMany({ _id: { $in: deviceIds } });
        await User.deleteMany({ _id: { $in: userIds } });
        console.log("Temporary test records removed.");
      }
    } catch (error) {
      console.error("Test cleanup failed:", error.message); process.exitCode = 1;
    } finally { await mongoose.disconnect(); }
  }
}
runTests();
