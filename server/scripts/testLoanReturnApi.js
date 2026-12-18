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
const { issueLoanDevice } = require("../src/services/loanLifecycleService");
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
      _id: userIds[index], fullName: `F4 Return API User ${index + 1}`,
      email: `f4-return-api-${tag}-${index}@example.test`, phone: "01000000000", password,
      role, authProvider: "local", isEmailVerified: true, isActive: index !== 7, acceptedTerms: true,
    })));
    await LoanDevice.create(deviceIds.map((_id, index) => ({
      _id, deviceCode: `F4-RETURN-API-${tag}-${index}`, name: `F4 Return API Device ${index}`,
      category: "Laptop", brand: "Test", model: "Test model", condition: "Good", accessories: ["Charger", "Case"],
    })));
    await LoanRequest.create(requestIds.map((_id, index) => ({
      _id, customer: userIds[2], device: deviceIds[index], contactName: "F4 Return API Customer", contactPhone: "01000000000",
    })));
    const handover = { condition: "Good", notes: "Device and accessories checked.", accessories: ["Charger", "Case"] };
    const agreements = [];
    for (let index = 0; index < 3; index += 1) {
      const agreement = await approveLoanRequest({ requestId: requestIds[index], actorId: userIds[0], lendingTerms: "Return all accessories by the due date." });
      agreements.push(index < 2 ? await issueLoanDevice({
        agreementId: agreement._id, actorId: userIds[0],
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString(), handoverCondition: handover,
      }) : agreement);
    }
    await new Promise((resolve, reject) => {
      server = app.listen(0, "127.0.0.1"); server.once("listening", resolve); server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const root = "/api/loan-agreements";
    const manager = tokenFor(0), admin = tokenFor(1), customer = tokenFor(2), otherCustomer = tokenFor(3);
    const mainId = String(agreements[0]._id);
    const goodInspection = () => ({ accepted: true, returnCondition: { ...handover }, discrepancies: "" });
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
      let result = await call("POST", `${root}/${mainId}/receive`, token);
      assert.equal(result.status, expectedStatus);
      result = await call("POST", `${root}/${mainId}/inspect`, token, goodInspection());
      assert.equal(result.status, expectedStatus);
    }
    async function assertAwaiting() {
      const device = await LoanDevice.findById(deviceIds[0]);
      const agreement = await LoanAgreement.findById(mainId);
      assert.equal(device.status, "AwaitingInspection");
      assert.equal(String(device.activeLoan), mainId);
      assert.equal(agreement.status, "AwaitingInspection");
      assert.equal(agreement.closedAt, null);
      return agreement;
    }

    await assertBlocked(undefined, 401); await assertBlocked("invalid-token", 401);
    pass("receipt and inspection require valid authentication.");
    for (const index of [2, 3, 4, 5, 6]) await assertBlocked(tokenFor(index), 403);
    pass("customers and unrelated employee roles cannot receive or inspect returns.");
    await assertBlocked(tokenFor(2, "Admin"), 403); await assertBlocked(tokenFor(7), 403);
    assert.equal((await LoanAgreement.findById(mainId)).status, "Issued");
    pass("forged claims and deactivated accounts cannot change return records.");

    let result = await call("POST", `${root}/${mainId}/inspect`, manager, goodInspection());
    assert.equal(result.status, 409);
    result = await call("POST", `${root}/${agreements[2]._id}/receive`, admin);
    assert.equal(result.status, 409);
    pass("inspection requires physical receipt and unissued reservations cannot be received.");

    for (const action of ["receive", "inspect"]) {
      result = await call("POST", `${root}/invalid-id/${action}`, manager, action === "inspect" ? goodInspection() : undefined);
      assert.equal(result.status, 400);
      result = await call("POST", `${root}/${new mongoose.Types.ObjectId()}/${action}`, admin, action === "inspect" ? goodInspection() : undefined);
      assert.equal(result.status, 404);
    }
    pass("receipt and inspection reject malformed or missing agreement IDs.");

    for (const body of [{ actorId: String(userIds[1]) }, { receivedAt: new Date().toISOString() }]) {
      result = await call("POST", `${root}/${mainId}/receive`, manager, body);
      assert.equal(result.status, 400);
    }
    assert.equal((await LoanAgreement.findById(mainId)).receivedAt, null);
    pass("clients cannot supply the receiving user or receipt timestamp.");

    result = await call("POST", `${root}/${mainId}/return-request`, otherCustomer);
    assert.equal(result.status, 404);
    result = await call("POST", `${root}/${mainId}/return-request`, customer);
    assert.equal(result.status, 200); assert.equal(result.data.agreement.status, "ReturnRequested");
    assert.equal((await LoanDevice.findById(deviceIds[0])).status, "Issued");
    pass("only the owner can request return and the request does not free the device.");

    const beforeReceipt = Date.now();
    const receipts = await Promise.all([
      call("POST", `${root}/${mainId}/receive`, manager),
      call("POST", `${root}/${mainId}/receive`, admin),
    ]);
    assert.deepEqual(receipts.map((item) => item.status).sort(), [200, 409]);
    const receivedAgreement = (await assertAwaiting());
    assert.ok(receivedAgreement.receivedAt.getTime() >= beforeReceipt);
    assert.ok([String(userIds[0]), String(userIds[1])].includes(String(receivedAgreement.receivedBy)));
    const recordedReceipt = receivedAgreement.receivedAt.toISOString();
    pass("competing receipts record arrival once and keep availability blocked.");

    result = await call("POST", `${root}/${agreements[1]._id}/receive`, admin, {});
    assert.equal(result.status, 200);
    assert.equal(result.data.agreement.status, "AwaitingInspection");
    assert.equal(result.data.agreement.receivedBy, String(userIds[1]));
    assert.equal(result.data.agreement.returnRequestedAt, null);
    pass("Admin can receive a direct centre return without a prior return request.");

    for (const body of [
      {}, { ...goodInspection(), accepted: "true" },
      { ...goodInspection(), returnCondition: { condition: "Invalid", accessories: [] } },
      { ...goodInspection(), returnCondition: { condition: "Good", accessories: [""] } },
      { ...goodInspection(), discrepancies: "x".repeat(2001) },
      { ...goodInspection(), actorId: String(userIds[1]) },
      { ...goodInspection(), inspectedAt: new Date().toISOString() },
      { ...goodInspection(), accepted: false },
    ]) {
      result = await call("POST", `${root}/${mainId}/inspect`, manager, body);
      assert.equal(result.status, 400);
    }
    assert.equal((await assertAwaiting()).inspectionHistory.length, 0);
    pass("invalid decisions, records and supplied audit fields cannot alter inspection history.");

    result = await call("POST", `${root}/${mainId}/inspect`, manager, {
      accepted: true, returnCondition: { condition: "Fair", notes: "Charger missing.", accessories: ["Case"] }, discrepancies: "",
    });
    assert.equal(result.status, 400);
    await assertAwaiting();
    pass("condition or accessory differences require discrepancy notes before acceptance.");

    result = await call("POST", `${root}/${mainId}/inspect`, manager, {
      accepted: false,
      returnCondition: { condition: "Fair", notes: "Charger missing; additional scratches.", accessories: ["Case"] },
      discrepancies: "Charger missing; additional scratches.",
    });
    assert.equal(result.status, 200); assert.equal(result.data.agreement.status, "AwaitingInspection");
    let current = await assertAwaiting();
    assert.equal(current.inspectionHistory.length, 1);
    assert.equal(current.inspectionHistory[0].accepted, false);
    assert.equal(String(current.inspectionHistory[0].inspectedBy), String(userIds[0]));
    pass("an unaccepted inspection saves its findings and keeps the loan open.");

    result = await call("PATCH", `/api/loan-devices/${deviceIds[0]}`, admin, { status: "Available" });
    assert.equal(result.status, 409);
    const nextRequestBody = { deviceId: String(deviceIds[0]), contactName: "F4 Return API Customer", contactPhone: "01000000000" };
    result = await call("POST", "/api/loan-requests", customer, nextRequestBody);
    assert.equal(result.status, 409);
    pass("neither pool editing nor another customer request can bypass pending inspection.");

    const acceptances = await Promise.all([
      call("POST", `${root}/${mainId}/inspect`, manager, goodInspection()),
      call("POST", `${root}/${mainId}/inspect`, admin, goodInspection()),
    ]);
    assert.deepEqual(acceptances.map((item) => item.status).sort(), [200, 409]);
    const closed = await LoanAgreement.findById(mainId);
    const available = await LoanDevice.findById(deviceIds[0]);
    assert.equal(closed.status, "Returned"); assert.ok(closed.closedAt);
    assert.equal(closed.receivedAt.toISOString(), recordedReceipt);
    assert.equal(closed.inspectionHistory.length, 2);
    assert.equal(closed.inspectionHistory[0].accepted, false);
    assert.equal(closed.inspectionHistory[0].discrepancies, "Charger missing; additional scratches.");
    assert.equal(closed.inspectionHistory[1].accepted, true);
    assert.equal(available.status, "Available"); assert.equal(available.activeLoan, null);
    assert.equal(available.condition, "Good");
    assert.deepEqual(available.accessories.toObject(), ["Charger", "Case"]);
    pass("acceptance closes the loan once, restores availability and preserves earlier inspection findings.");

    result = await call("POST", `${root}/${mainId}/inspect`, manager, goodInspection()); assert.equal(result.status, 409);
    result = await call("POST", `${root}/${mainId}/receive`, admin); assert.equal(result.status, 409);
    result = await call("POST", `${root}/${mainId}/return-request`, customer); assert.equal(result.status, 409);
    assert.equal((await LoanAgreement.findById(mainId)).inspectionHistory.length, 2);
    pass("closed loans cannot be received, inspected or return-requested again.");

    result = await call("GET", `${root}/manage?status=Returned&limit=100`, admin);
    assert.equal(result.status, 200);
    const history = result.data.agreements.find((agreement) => agreement._id === mainId);
    assert.ok(history); assert.equal(history.inspectionHistory.length, 2);
    result = await call("GET", `${root}/mine`, customer);
    assert.equal(result.status, 200);
    const customerHistory = result.data.agreements.find((agreement) => agreement._id === mainId);
    assert.ok(customerHistory); assert.equal(customerHistory.status, "Returned");
    pass("the accepted return appears in staff and owning-customer history.");

    result = await call("POST", "/api/loan-requests", customer, nextRequestBody);
    assert.equal(result.status, 201);
    result = await call("POST", `/api/loan-requests/${result.data.request._id}/approve`, manager, { lendingTerms: "New loan after accepted return." });
    assert.equal(result.status, 200);
    assert.notEqual(result.data.agreement._id, mainId);
    assert.equal(result.data.agreement.status, "Reserved");
    assert.equal((await LoanAgreement.findById(mainId)).status, "Returned");
    pass("an accepted return allows a new request and independent reservation for the same device.");

    result = await call("POST", `${root}/${agreements[1]._id}/inspect`, admin, {
      accepted: true, returnCondition: { condition: "Fair", notes: "Charger missing.", accessories: ["Case"] },
      discrepancies: "Missing charger acknowledged when accepting the return.",
    });
    assert.equal(result.status, 200); assert.equal(result.data.agreement.status, "Returned");
    assert.equal(result.data.agreement.inspectedBy, String(userIds[1]));
    const directDevice = await LoanDevice.findById(deviceIds[1]);
    assert.equal(directDevice.status, "Available"); assert.equal(directDevice.condition, "Fair");
    assert.deepEqual(directDevice.accessories.toObject(), ["Case"]);
    pass("Admin acceptance can retain documented discrepancies and the actual returned condition.");

    await User.updateOne({ _id: userIds[0] }, { $set: { role: "Customer" } });
    await assertBlocked(manager, 403);
    pass("a role change takes effect for existing receipt and inspection tokens.");
    console.log(`All ${passed} loan return API tests passed.`);
  } catch (error) {
    console.error("TEST FAILED:", error.message); process.exitCode = 1;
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
      console.error("Test cleanup failed:", error.message); process.exitCode = 1;
    } finally { await mongoose.disconnect(); }
  }
}
runTests();
