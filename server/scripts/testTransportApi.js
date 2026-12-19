const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { connectTests } = require("./f15DevDatabase");
const User = require("../src/models/User");
const Task = require("../src/models/TransportTask");
const LoanDevice = require("../src/models/LoanDevice");
const LoanRequest = require("../src/models/LoanRequest");
const LoanAgreement = require("../src/models/LoanAgreement");
const { issueLoanDevice } = require("../src/services/loanLifecycleService");
const { receiveLoanReturn, requestLoanReturn } = require("../src/services/loanReturnService");
const { inspectLoanReturn } = require("../src/services/loanInspectionService");
const { updateLoanDevice } = require("../src/services/loanDeviceManagementService");
const { createTransportRouter } = require("../src/routes/transportRoutes");
const { createReverseGeocoder } = require("../src/services/transportGeocoding");
const makeIds = n => Array.from({ length: n }, () => new mongoose.Types.ObjectId());
const users = makeIds(12), cases = makeIds(15), invoiceIds = makeIds(6), devices = makeIds(4), agreements = makeIds(4), requests = makeIds(4);
const roles = ["Customer", "Customer", "Manager", "Admin", "Delivery Staff", "Delivery Staff", "Technician", "Inventory Officer", "Customer", "Customer", "Delivery Staff", "Manager"];
const suffix = crypto.randomUUID(), tokens = [];
let server, base, connected = false, count = 0;
const pass = name => { count++; console.log(`PASS: ${name}`); };
function sign(index, claim = roles[index]) { return jwt.sign({ id: String(users[index]), role: claim }, process.env.JWT_SECRET, { expiresIn: "20m" }); }
async function send(method, path, body, actor = 0) {
  const auth = typeof actor === "number" ? tokens[actor] : actor;
  const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json() };
}
async function call(method, path, body, actor = 0, status = 200) {
  const result = await send(method, path, body, actor);
  assert.equal(result.status, status, `${method} ${path}: ${JSON.stringify(result.body)}`);
  return result.body;
}
const body = (type, sourceId, patch = {}) => ({ type, sourceId: String(sourceId),
  contact: { name: "F15 Test Customer", phone: "01000000000" },
  location: { latitude: 23.8103, longitude: 90.4125, address: "Test confirmed address, Dhaka", confirmed: true }, ...patch });
async function create(type, source, actor = 0) { return (await call("POST", "/", body(type, source), actor, 201)).task; }
async function assign(task, staff = 4, actor = 2) { return (await call("PATCH", `/${task._id}/assignment`, { expectedVersion: task.__v, deliveryStaffId: String(users[staff]) }, actor)).task; }
async function complete(task, actor = 4) { return (await call("POST", `/${task._id}/complete`, { expectedVersion: task.__v, notes: "Physical handover completed." }, actor)).task; }
const condition = { condition: "Good", accessories: ["Charger"], notes: "Checked" };

async function main() {
  await connectTests(); connected = true;
  const db = mongoose.connection.db, repairCases = db.collection("repaircases"), invoices = db.collection("invoices");
  for (const Model of [User, Task, LoanDevice, LoanRequest, LoanAgreement]) await Model.init();
  await User.create(roles.map((role, i) => ({ _id: users[i], fullName: `F15 Test ${i}`, email: `f15-${suffix}-${i}@example.test`, phone: "01000000000",
    password: crypto.randomBytes(32).toString("hex"), role, authProvider: "local", isActive: ![9, 10, 11].includes(i), isEmailVerified: i !== 8, acceptedTerms: true })));
  roles.forEach((_, i) => tokens.push(sign(i)));
  const now = new Date(), past = new Date(now.getTime() - 86400000), future = new Date(now.getTime() + 86400000);
  const quote = { version: 1, status: "Accepted", total: 2500, createdAt: past, validUntil: future, warrantyTerms: "30 days for completed repair work" };
  const qualityChecks = ["Power-on and charging", "Core functionality", "Final visual inspection"].map(name => ({ name, result: "Pass", notes: "Verified" }));
  function record(i, patch = {}) { return { _id: cases[i], __v: 0, caseNumber: `F15-${suffix}-${i}`, customerUser: users[0],
    customer: { name: "F15 Test", email: "private@example.test" }, device: { category: "Smartphone", brand: "Test", model: `Phone ${i}` },
    intake: { method: "Walk-in", receivedAt: past }, status: "Ready for return", quotations: [structuredClone(quote)],
    execution: { outcome: "Repaired", closedAt: past, readyForReturnAt: past, progress: 100, tasks: [{ status: "Done" }],
      checks: structuredClone(qualityChecks), workRevision: 1, checksWorkRevision: 1, checksQuotationVersion: 1 }, ...patch }; }
  const records = Array.from({ length: 15 }, (_, i) => record(i));
  for (const i of [0, 1, 13, 14]) records[i] = record(i, { status: "Submitted", intake: { method: "Pickup" }, quotations: [], execution: undefined });
  records[1].customerUser = users[1];
  records[4] = record(4, { status: "Quotation rejected", quotations: [{ ...quote, status: "Rejected", respondedAt: past }], execution: undefined });
  records[5] = record(5, { status: "Closed - unrepairable", diagnosis: { unrepairable: true, unrepairableReason: "Severe damage" }, quotations: [], execution: undefined });
  records[6].status = "Repair unsuccessful"; records[6].execution.outcome = "Unsuccessful"; records[6].execution.outcomeReason = "Board cannot be repaired";
  records[6].execution.checks[0].result = "Fail"; records[6].quotations[0].total = 0;
  records[7].execution.checks[0].result = "Fail"; records[7].quotations[0].total = 0;
  records[8].quotations[0].total = 0;
  records[10].quotations[0].version = 2;
  records[10].execution.checksQuotationVersion = 2;
  await repairCases.insertMany(records);
  const invoice = (index, caseIndex, patch = {}) => ({ _id: invoiceIds[index], repairCase: cases[caseIndex], customer: users[0], quotationVersion: 1,
    status: "Paid", currency: "BDT", totalAmountPaisa: 250000, paidAmountPaisa: 250000, outstandingAmountPaisa: 0, ...patch });
  await invoices.insertMany([invoice(0, 2), invoice(1, 3, { status: "Issued", paidAmountPaisa: 0, outstandingAmountPaisa: 250000 }),
    invoice(2, 10, { quotationVersion: 1, status: "Issued", paidAmountPaisa: 0, outstandingAmountPaisa: 250000 }),
    invoice(3, 10, { quotationVersion: 2 }), invoice(4, 11, { customer: users[1] }), invoice(5, 12)]);
  for (let i = 0; i < 4; i++) {
    const customer = i === 2 ? users[1] : users[0], status = i === 0 ? "Reserved" : "Issued";
    await LoanDevice.create({ _id: devices[i], deviceCode: `F15-${suffix.slice(0,20)}-${i}`, name: `Loan phone ${i}`, brand: "Test", model: "Phone", category: "Smartphone", condition: "Good", accessories: ["Charger"], status, activeLoan: agreements[i] });
    await LoanRequest.create({ _id: requests[i], customer, device: devices[i], contactName: "F15 Test Customer", contactPhone: "01000000000", status: "Approved", loanAgreement: agreements[i] });
    await LoanAgreement.create({ _id: agreements[i], request: requests[i], customer, device: devices[i], lendingTerms: "Return phone and charger", status,
      approvedBy: users[2], approvedAt: past, ...(status === "Issued" ? { issuedBy: users[2], issuedAt: past, dueDate: future, handoverCondition: condition } : {}) });
  }
  const app = express(); app.use(express.json());
  app.use("/api/transport", createTransportRouter({ reverseGeocode: createReverseGeocoder({ apiKey: () => "fixture-key", fetchImpl: async () => ({ ok: true, json: async () => ({ results: [{ formatted: "Mock suggestion, Dhaka" }] }) }) }) }));
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ message: error.message }));
  server = await new Promise(resolve => { const running = app.listen(0, "127.0.0.1", () => resolve(running)); });
  base = `http://127.0.0.1:${server.address().port}/api/transport`;
  const dummy = String(new mongoose.Types.ObjectId());
  const endpoints = [["GET", "/"], ["GET", "/options"], ["GET", "/staff"], ["GET", `/${dummy}`], ["POST", "/"], ["POST", "/reverse-geocode"],
    ["PATCH", `/${dummy}/assignment`], ["POST", `/${dummy}/complete`], ["POST", `/${dummy}/cancel`]];
  for (const [method, path] of endpoints) await call(method, path, undefined, null, 401);
  await call("GET", "/", undefined, "invalid-token", 401);
  pass("all transport endpoints require shared authentication and reject invalid tokens");
  for (const actor of [6, 7, 8, 9]) await call("GET", "/", undefined, actor, 403);
  await call("GET", "/", undefined, sign(6, "Admin"), 403);
  await call("POST", "/", body("RepairPickup", cases[0]), sign(2, "Customer"), 403);
  pass("unrelated roles, unverified/inactive customers and forged role claims are blocked");
  const options = await call("GET", "/options");
  assert.ok(options.options.some(option => option.type === "RepairPickup" && option.sourceId === String(cases[0]) && option.eligible));
  assert.ok(!JSON.stringify(options).includes(String(cases[1]))); assert.ok(!JSON.stringify(options).includes("private@example.test"));
  assert.ok(!options.options.find(option => option.sourceId === String(cases[3]) && option.type === "RepairReturn").eligible);
  pass("customer options are owner-scoped and show eligibility without exposing private case data");
  const point = { latitude: 23.8103, longitude: 90.4125 };
  assert.equal((await call("POST", "/reverse-geocode", point)).address, "Mock suggestion, Dhaka");
  await call("POST", "/reverse-geocode", { latitude: 91, longitude: 90 }, 0, 400);
  await call("POST", "/reverse-geocode", point, 4, 403);
  pass("address lookup validates coordinates and is limited to verified customers");
  for (const patch of [{ customer: String(users[1]) }, { status: "Completed" }, { completedAt: now.toISOString() },
    { location: { ...body("RepairPickup", cases[0]).location, confirmed: false } }, { contact: { name: "Test", phone: "abc" } },
    { type: "Other" }, { sourceId: { $ne: null } }]) await call("POST", "/", body("RepairPickup", cases[0], patch), 0, 400);
  await call("POST", "/", body("RepairPickup", cases[1]), 0, 404);
  await call("POST", "/", body("RepairPickup", new mongoose.Types.ObjectId()), 0, 404);
  assert.equal(await Task.countDocuments({ customer: { $in: users } }), 0);
  pass("invalid requests, forged identity/audit fields and foreign/missing source IDs cannot create tasks");
  for (const i of [3, 7, 9, 10, 11]) await call("POST", "/", body("RepairReturn", cases[i]), 0, 409);
  pass("unpaid, missing, inconsistent and older outstanding invoices and failed quality checks block return requests");
  let pickup = await create("RepairPickup", cases[0]);
  await call("POST", "/", body("RepairPickup", cases[0]), 0, 409);
  assert.equal(pickup.status, "Pending"); assert.equal(pickup.location.confirmed, true);
  pass("confirmed addresses and map pins are persisted and duplicate pending tasks are prevented");
  assert.equal((await call("GET", "/", undefined, 1)).total, 0);
  assert.equal((await call("GET", "/", undefined, 4)).total, 0);
  assert.ok((await call("GET", "/", undefined, 2)).tasks.some(task => task._id === pickup._id));
  await call("GET", `/${pickup._id}`, undefined, 1, 404);
  await call("GET", "/invalid", undefined, 0, 400);
  pass("customers see their own tasks, managers see all, and unassigned delivery staff see none");
  const directory = (await call("GET", "/staff", undefined, 2)).staff;
  assert.ok(directory.some(person => person._id === String(users[4])) && directory.some(person => person._id === String(users[5])));
  assert.ok(!directory.some(person => person._id === String(users[10]))); assert.ok(directory.every(person => !person.email && !person.phone));
  await call("GET", "/staff", undefined, 0, 403);
  pass("only managers can list active Delivery Staff and the directory exposes selected fields only");
  for (const actor of [0, 4]) await call("PATCH", `/${pickup._id}/assignment`, { expectedVersion: 0, deliveryStaffId: String(users[4]) }, actor, 403);
  for (const target of [6, 10]) await call("PATCH", `/${pickup._id}/assignment`, { expectedVersion: 0, deliveryStaffId: String(users[target]) }, 2, 400);
  pickup = await assign(pickup, 4, 3);
  assert.equal(pickup.history.at(-1).actor, String(users[3]));
  pass("Manager/Admin can assign only active Delivery Staff and the authenticated assigner is audited");
  await call("GET", `/${pickup._id}`, undefined, 5, 404);
  await call("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v }, 5, 404);
  await call("PATCH", `/${pickup._id}/assignment`, { expectedVersion: 0, deliveryStaffId: String(users[5]) }, 2, 409);
  pickup = await assign(pickup, 5);
  await call("GET", `/${pickup._id}`, undefined, 4, 404);
  await call("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v }, 4, 404);
  pass("reassignment revokes previous staff access and stale assignment versions cannot overwrite it");
  for (const actor of [0, 2]) await call("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v }, actor, 403);
  await call("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v, completedBy: String(users[2]) }, 5, 400);
  await call("POST", `/${pickup._id}/complete`, { expectedVersion: 0 }, 5, 409);
  const attempts = await Promise.all([send("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v }, 5), send("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v }, 5)]);
  assert.deepEqual(attempts.map(result => result.status).sort(), [200, 409]);
  pickup = (await call("GET", `/${pickup._id}`)).task;
  const collectedCase = await repairCases.findOne({ _id: cases[0] });
  assert.equal(collectedCase.transport.pickupCompletedAt.toISOString(), pickup.completedAt);
  assert.equal(collectedCase.intake.receivedAt, undefined);
  assert.equal(pickup.completedBy, String(users[5]));
  pass("competing completion attempts complete once, record server time/actor and preserve F1 assessment receipt responsibilities");
  await call("POST", `/${pickup._id}/complete`, { expectedVersion: pickup.__v }, 5, 409);
  await call("POST", "/", body("RepairPickup", cases[0]), 0, 409);
  pass("completed handovers cannot be repeated or requested again");
  let cancelled = await assign(await create("RepairPickup", cases[13]));
  await call("POST", `/${cancelled._id}/cancel`, { expectedVersion: cancelled.__v, reason: "" }, 2, 400);
  await call("POST", `/${cancelled._id}/cancel`, { expectedVersion: cancelled.__v, reason: "Customer changed plan" }, 0, 403);
  cancelled = (await call("POST", `/${cancelled._id}/cancel`, { expectedVersion: cancelled.__v, reason: "Customer changed plan" }, 3)).task;
  await call("POST", `/${cancelled._id}/complete`, { expectedVersion: cancelled.__v }, 4, 409);
  assert.equal(cancelled.active, false); await create("RepairPickup", cases[13]);
  pass("only managers cancel pending tasks with a reason, preserve history and release the duplicate lock");
  const returned = await complete(await assign(await create("RepairReturn", cases[2])));
  const delivered = await repairCases.findOne({ _id: cases[2] });
  assert.equal(delivered.transport.returnDeliveredAt.toISOString(), returned.completedAt);
  assert.equal(delivered.transport.deliveredOutcome, "Repaired"); assert.equal(delivered.transport.warrantyTerms, quote.warrantyTerms);
  await call("POST", "/", body("RepairReturn", cases[2]), 0, 409);
  pass("repair return records an immutable completion date and repair/warranty snapshot for future warranty assessment");
  let stale = await assign(await create("RepairReturn", cases[12]));
  await invoices.updateOne({ _id: invoiceIds[5] }, { $set: { paidAmountPaisa: 249900, outstandingAmountPaisa: 100, status: "Partially Paid" } });
  await call("POST", `/${stale._id}/complete`, { expectedVersion: stale.__v }, 4, 409);
  assert.equal((await Task.findById(stale._id)).status, "Pending");
  await invoices.updateOne({ _id: invoiceIds[5] }, { $set: { paidAmountPaisa: 250000, outstandingAmountPaisa: 0, status: "Paid" } });
  await repairCases.updateOne({ _id: cases[12] }, { $set: { "execution.checks.0.result": "Fail" }, $inc: { __v: 1 } });
  await call("POST", `/${stale._id}/complete`, { expectedVersion: stale.__v }, 4, 409);
  pass("payment and quality eligibility are rechecked at completion rather than trusting the earlier request");
  for (const i of [4, 5, 6, 8]) {
    const before = await repairCases.findOne({ _id: cases[i] });
    await complete(await assign(await create("RepairReturn", cases[i])));
    const after = await repairCases.findOne({ _id: cases[i] });
    if (i !== 8) assert.equal(after.transport.warrantyTerms, "");
    if (i === 6) assert.deepEqual(after.execution.checks, before.execution.checks);
  }
  pass("rejected, unrepairable, unsuccessful and zero-cost outcomes can return without inventing a successful repair or erasing failures");
  await call("POST", "/", body("LoanDelivery", agreements[2]), 0, 404);
  await call("POST", "/", body("LoanCollection", agreements[2]), 0, 404);
  let loanDelivery = await assign(await create("LoanDelivery", agreements[0]));
  await call("POST", `/${loanDelivery._id}/complete`, { expectedVersion: loanDelivery.__v }, 4, 409);
  const issued = await issueLoanDevice({ agreementId: agreements[0], actorId: users[2], dueDate: future.toISOString(), handoverCondition: condition });
  await call("POST", "/", body("LoanCollection", agreements[0]), 0, 409);
  await complete(loanDelivery);
  const afterDelivery = await LoanAgreement.findById(agreements[0]).lean();
  assert.equal(afterDelivery.issuedAt.toISOString(), issued.issuedAt.toISOString());
  assert.equal(afterDelivery.dueDate.toISOString(), issued.dueDate.toISOString());
  pass("loan delivery requires an approved loan, cannot overlap a pending collection, and preserves F4 issue/deadline records");
  let collectionTask = await assign(await create("LoanCollection", agreements[0]));
  await requestLoanReturn({ agreementId: agreements[0], customerId: users[0] });
  collectionTask = await complete(collectionTask);
  let received = await LoanAgreement.findById(agreements[0]).lean();
  assert.equal(received.status, "AwaitingInspection"); assert.ok(received.receivedAt);
  assert.equal((await LoanDevice.findById(devices[0])).status, "AwaitingInspection");
  await assert.rejects(updateLoanDevice({ deviceId: devices[0], actorId: users[2], changes: { status: "Available" } }), error => error.statusCode === 409);
  pass("completed loan collection atomically records centre receipt through F4 and keeps availability blocked for inspection");
  await inspectLoanReturn({ agreementId: agreements[0], actorId: users[2], accepted: true, returnCondition: condition, discrepancies: "" });
  assert.equal((await LoanDevice.findById(devices[0])).status, "Available");
  assert.equal((await LoanAgreement.findById(agreements[0])).status, "Returned");
  assert.equal((await Task.findById(collectionTask._id)).status, "Completed");
  pass("only a subsequent F4 accepted inspection restores availability while F15 history remains intact");
  let rollback = await assign(await create("LoanCollection", agreements[1]));
  const originalSave = Task.prototype.save;
  Task.prototype.save = function (...args) {
    if (String(this._id) === rollback._id && this.status === "Completed") throw new Error("Simulated completion failure");
    return originalSave.apply(this, args);
  };
  try { await call("POST", `/${rollback._id}/complete`, { expectedVersion: rollback.__v }, 4, 500); }
  finally { Task.prototype.save = originalSave; }
  received = await LoanAgreement.findById(agreements[1]).lean();
  assert.equal(received.status, "Issued"); assert.equal(received.receivedAt, null);
  assert.equal((await LoanDevice.findById(devices[1])).status, "Issued");
  assert.equal((await Task.findById(rollback._id)).status, "Pending");
  await complete(rollback);
  pass("a failed completion rolls back loan receipt and availability; a direct return without a prior customer return request succeeds");
  const external = await assign(await create("LoanCollection", agreements[3]));
  await receiveLoanReturn({ agreementId: agreements[3], actorId: users[2] });
  await call("POST", `/${external._id}/complete`, { expectedVersion: external.__v }, 4, 409);
  pass("a loan already received separately cannot be collected again or have its receipt overwritten");
  const accountTask = await assign(await create("RepairPickup", cases[14]));
  await User.updateOne({ _id: users[4] }, { $set: { role: "Technician" } });
  await call("POST", `/${accountTask._id}/complete`, { expectedVersion: accountTask.__v }, 4, 403);
  await User.updateOne({ _id: users[4] }, { $set: { role: "Delivery Staff", isActive: false } });
  await call("GET", "/", undefined, 4, 403);
  await User.updateOne({ _id: users[2] }, { $set: { isActive: false } });
  await call("GET", "/staff", undefined, 2, 403);
  pass("role changes and deactivation immediately block existing staff tokens");
  for (const query of ["page=0", "limit=101", "status=Issued", "customer=forged", "page=1e2"])
    await call("GET", `/?${query}`, undefined, 0, 400);
  const page = await call("GET", "/?page=1&limit=1&status=Completed");
  assert.equal(page.tasks.length, 1); assert.ok(page.total > 1);
  assert.equal((await call("GET", "/?status=Cancelled")).tasks[0].status, "Cancelled");
  pass("history preserves Completed/Cancelled records with bounded pagination and validated filters");
  for (let i = 0; i < 30; i++) await call("POST", "/reverse-geocode", point, 1);
  await call("POST", "/reverse-geocode", point, 1, 429);
  pass("address lookups have a per-user limit without affecting task history access");
  console.log(`All ${count} transport API/integration checks passed.`);
}
main().catch(error => { console.error("TEST FAILED:", error.message); process.exitCode = 1; }).finally(async () => {
  try {
    if (server) await new Promise(resolve => server.close(resolve));
    if (connected) {
      await Task.deleteMany({ customer: { $in: users } });
      await LoanAgreement.deleteMany({ _id: { $in: agreements } });
      await LoanRequest.deleteMany({ _id: { $in: requests } });
      await LoanDevice.deleteMany({ _id: { $in: devices } });
      await mongoose.connection.db.collection("repaircases").deleteMany({ _id: { $in: cases } });
      await mongoose.connection.db.collection("invoices").deleteMany({ _id: { $in: invoiceIds } });
      await User.deleteMany({ _id: { $in: users } });
      console.log("Temporary F15 records removed from the isolated F15 test database.");
    }
  } catch (error) { console.error("Cleanup failed:", error.message); process.exitCode = 1; }
  await mongoose.disconnect();
});
