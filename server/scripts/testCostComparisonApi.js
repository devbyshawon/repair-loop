const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { connectF8Tests } = require("./f8DevDatabase");
const User = require("../src/models/User");
const CostComparison = require("../src/models/CostComparison");
const routes = require("../src/routes/costComparisonRoutes");

const suffix = crypto.randomUUID();
const userIds = Array.from({ length: 9 }, () => new mongoose.Types.ObjectId());
const caseIds = Array.from({ length: 12 }, () => new mongoose.Types.ObjectId());
const roles = ["Customer", "Customer", "Manager", "Admin", "Technician", "Inventory Officer", "Delivery Staff", "Customer", "Customer"];
let server, base, checks = 0, connected = false;
const tokens = [];
function pass(name) { checks += 1; console.log(`PASS: ${name}`); }
function token(index, role = roles[index]) { return jwt.sign({ id: String(userIds[index]), role }, process.env.JWT_SECRET, { expiresIn: "10m" }); }
async function call(method, endpoint, body, auth = tokens[0], expected = 200) {
  const response = await fetch(`${base}${endpoint}`, { method,
    headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${endpoint}: ${JSON.stringify(result)}`);
  return result;
}
const caseId = index => String(caseIds[index]);
const previewBody = (index = 0, extra = {}) => ({ repairCaseId: caseId(index), quotationVersion: 1, replacementPrice: 10000, budget: 4000, ...extra });
const saveBody = (index = 0, extra = {}) => ({ ...previewBody(index), scenarioName: "First scenario", ...extra });

async function main() {
  await connectF8Tests(); connected = true;
  const cases = mongoose.connection.db.collection("repaircases");
  await Promise.all([User.init(), CostComparison.init()]);
  await User.create(roles.map((role, index) => ({ _id: userIds[index], fullName: `F8 Test ${index}`,
    email: `f8-${suffix}-${index}@example.test`, phone: "01000000000", password: crypto.randomBytes(32).toString("hex"),
    role, authProvider: "local", isActive: index !== 8, isEmailVerified: index !== 7, acceptedTerms: true })));
  roles.forEach((_, index) => tokens.push(token(index)));
  const now = new Date();
  const ago = new Date(now.getTime() - 86400000);
  const future = new Date(now.getTime() + 86400000);
  const makeQuote = changes => ({ version: 1, status: "Pending", total: 2500, createdAt: ago, validUntil: future,
    items: [{ description: "Screen", type: "Part", quantity: 1, unitPrice: 2500 }], scope: "Screen repair",
    warrantyTerms: "Test warranty", issuedBy: userIds[2], ...changes });
  const makeCase = (index, changes = {}) => ({ _id: caseIds[index], caseNumber: `F8-TEST-${suffix}-${index}`,
    customerUser: userIds[0], customer: { name: "F8 Test", email: "hidden@example.test", phone: "01000000000" },
    assignedTechnician: userIds[4], device: { category: "Smartphone", brand: "Test", model: `Phone ${index}`, serialNumber: "PRIVATE", reportedFaults: "Test" },
    diagnosis: { unrepairable: false, findings: "PRIVATE" }, conditionPhotos: [{ data: Buffer.from("PRIVATE PHOTO") }],
    quotations: [makeQuote()], status: "Awaiting approval", createdAt: ago, updatedAt: ago, __v: 0, ...changes });
  await cases.insertMany([
    makeCase(0), makeCase(1, { quotations: [makeQuote({ status: "Accepted", total: 1500 })], status: "Approved" }),
    makeCase(2, { quotations: [makeQuote({ validUntil: ago })] }),
    makeCase(3, { quotations: [makeQuote({ status: "Superseded", supersededAt: ago }), makeQuote({ version: 2, validUntil: ago })] }),
    makeCase(4, { quotations: [makeQuote({ status: "Rejected" })], status: "Quotation rejected" }),
    makeCase(5, { diagnosis: { unrepairable: true } }),
    makeCase(6, { quotations: [makeQuote({ createdAt: future })] }),
    makeCase(7, { customerUser: userIds[1] }),
    makeCase(8, { customerUser: null, customer: { email: `f8-${suffix}-0@example.test` } }),
    makeCase(9, { quotations: [makeQuote({ total: 0 })] }),
    makeCase(10, { quotations: [makeQuote({ total: -1 })] }),
    makeCase(11, { quotations: [] }),
  ]);
  const app = express(); app.use(express.json()); app.use("/api/cost-comparisons", routes);
  app.use((error, _req, res, _next) => res.status(500).json({ message: error.message }));
  server = await new Promise(resolve => { const running = app.listen(0, "127.0.0.1", () => resolve(running)); });
  base = `http://127.0.0.1:${server.address().port}/api/cost-comparisons`;

  const endpoints = [["GET", "/quotations"], ["GET", "/"], ["POST", "/preview"], ["POST", "/"],
    ["PATCH", `/${new mongoose.Types.ObjectId()}/preference`], ["DELETE", `/${new mongoose.Types.ObjectId()}`]];
  for (const [method, endpoint] of endpoints) await call(method, endpoint, undefined, null, 401);
  pass("all comparison endpoints require shared authentication");
  await call("GET", "/quotations", undefined, "invalid-token", 401);
  pass("invalid tokens cannot access customer quotations");
  for (let index = 2; index <= 6; index++) {
    for (const [method, endpoint] of endpoints) await call(method, endpoint, undefined, token(index, "Customer"), 403);
  }
  pass("Manager, Admin and unrelated staff roles are blocked despite forged Customer claims");
  await call("GET", "/quotations", undefined, tokens[7], 403);
  await call("GET", "/quotations", undefined, tokens[8], 403);
  pass("unverified and deactivated customer accounts are blocked");

  const catalog = await call("GET", "/quotations");
  assert.deepEqual(new Set(catalog.quotations.map(quote => quote.repairCaseId)), new Set([caseId(0), caseId(1), caseId(9)]));
  pass("only the owner's latest current Pending or Accepted quotations are offered, including zero-cost repairs");
  const exposed = JSON.stringify(catalog);
  for (const field of ["PRIVATE", "customerUser", "issuedBy", "hidden@example.test", "conditionPhotos", "assignedTechnician"])
    assert.ok(!exposed.includes(field), `Unexpected exposed field: ${field}`);
  pass("quotation summaries exclude photographs, staff identity and unrelated customer data");

  const preview = (await call("POST", "/preview", previewBody())).comparison;
  assert.equal(preview.repairCost, 2500); assert.equal(preview.priceDifference, 7500); assert.equal(preview.repairPercentage, 25);
  assert.equal(preview.repairFitsBudget, true); assert.equal(preview.replacementFitsBudget, false);
  assert.equal(preview.quotation.status, "Pending");
  pass("a quotation can be compared before approval using its server-side total");
  for (const [replacementPrice, budget, repairFitsBudget, replacementFitsBudget, cheaperOption] of [
    [1000, 0, false, false, "Replacement"], [1000, 1000, false, true, "Replacement"],
    [2500, 2500, true, true, "Equal"], [10000, 4000, true, false, "Repair"],
  ]) {
    const result = (await call("POST", "/preview", previewBody(0, { replacementPrice, budget }))).comparison;
    assert.equal(result.repairFitsBudget, repairFitsBudget); assert.equal(result.replacementFitsBudget, replacementFitsBudget);
    assert.equal(result.cheaperOption, cheaperOption);
  }
  pass("both, either and neither budget outcomes and equal-cost options are correct");
  await cases.updateOne({ _id: caseIds[0] }, { $set: { "quotations.0.total": 0.1 } });
  const decimals = (await call("POST", "/preview", previewBody(0, { replacementPrice: 0.3, budget: 0.1 }))).comparison;
  assert.equal(decimals.priceDifference, 0.2); assert.equal(decimals.repairPercentage, 33.33);
  await cases.updateOne({ _id: caseIds[0] }, { $set: { "quotations.0.total": 2500 } });
  pass("decimal money is calculated using cents and displayed percentages are rounded");
  const free = (await call("POST", "/preview", previewBody(9, { budget: 0 }))).comparison;
  assert.equal(free.repairFitsBudget, true); assert.equal(free.repairPercentage, 0);
  pass("free repair quotations and a zero budget are supported without division by zero");

  for (const changes of [{ replacementPrice: 0 }, { replacementPrice: -1 }, { replacementPrice: "10000" },
    { replacementPrice: 1000000000001 }, { replacementPrice: 1.001 }, { budget: -1 }, { budget: null }, { budget: "4000" },
    { quotationVersion: 0 }, { quotationVersion: "1" }, { quotationVersion: null }, { repairCost: 1 }, { customer: String(userIds[1]) },
    { quotation: { total: 1 } }, { preferredOption: "Repair" }, { repairCaseId: { $ne: null } }]) {
    await call("POST", "/preview", previewBody(0, changes), tokens[0], 400);
  }
  await call("POST", "/", saveBody(0, { scenarioName: " " }), tokens[0], 400);
  await call("POST", "/", saveBody(0, { preferredOption: "Approved" }), tokens[0], 400);
  assert.equal(await CostComparison.countDocuments({ customer: userIds[0] }), 0);
  pass("invalid prices, budgets, versions, identity fields and supplied results cannot create scenarios");
  await call("POST", "/preview", previewBody(7), tokens[0], 404);
  await call("POST", "/", saveBody(7), tokens[0], 404);
  await call("POST", "/preview", previewBody(0, { repairCaseId: "invalid" }), tokens[0], 400);
  await call("POST", "/preview", previewBody(0, { repairCaseId: String(new mongoose.Types.ObjectId()) }), tokens[0], 404);
  pass("cross-customer, malformed and missing repair-case IDs are rejected");
  for (const index of [2, 3, 4, 5, 6, 10, 11]) await call("POST", "/preview", previewBody(index), tokens[0], 409);
  await call("POST", "/preview", previewBody(0, { quotationVersion: 2 }), tokens[0], 409);
  pass("expired, rejected, superseded, invalid and unrepairable sources cannot be compared or bypassed with an old revision");

  const sourceBefore = await cases.findOne({ _id: caseIds[0] });
  const saved1 = (await call("POST", "/", saveBody(0, { scenarioName: "  Standard replacement  ", preferredOption: "Repair" }), tokens[0], 201)).comparison;
  const saved2 = (await call("POST", "/", saveBody(0, { scenarioName: "Cheaper replacement", replacementPrice: 2000, budget: 2000 }), tokens[0], 201)).comparison;
  assert.notEqual(saved1._id, saved2._id); assert.equal(saved1.scenarioName, "Standard replacement");
  assert.equal(saved1.quotation.total, 2500); assert.equal(saved2.cheaperOption, "Replacement"); assert.equal(saved2.preferredOption, "Undecided");
  pass("multiple named scenarios retain independent server-verified quotation snapshots and input amounts");
  const history = await call("GET", "/?page=1&limit=1");
  assert.equal(history.total, 2); assert.equal(history.comparisons.length, 1);
  assert.equal((await call("GET", "/?page=2&limit=1")).comparisons.length, 1);
  assert.equal((await call("GET", "/?page=1&limit=10", undefined, tokens[1])).total, 0);
  for (const query of ["page=0", "limit=101", "page=1.5", "page=1000001", "page=1e2", "customer=forged", "limit[]=2"])
    await call("GET", `/?${query}`, undefined, tokens[0], 400);
  pass("saved history is owner-scoped, paginated deterministically and validates pagination");
  await call("PATCH", `/${saved1._id}/preference`, { preferredOption: "Replacement" }, tokens[1], 404);
  await call("DELETE", `/${saved1._id}`, undefined, tokens[1], 404);
  await call("PATCH", "/invalid/preference", { preferredOption: "Repair" }, tokens[0], 400);
  await call("PATCH", `/${new mongoose.Types.ObjectId()}/preference`, { preferredOption: "Repair" }, tokens[0], 404);
  await call("PATCH", `/${saved1._id}/preference`, { preferredOption: "Repair", repairCost: 1 }, tokens[0], 400);
  await call("PATCH", `/${saved1._id}/preference`, { preferredOption: "Approve" }, tokens[0], 400);
  pass("another customer cannot change or delete saved comparisons, and update payloads cannot modify prices");
  await call("PATCH", `/${saved1._id}/preference`, { preferredOption: "Replacement" });
  assert.equal((await CostComparison.findById(saved1._id)).preferredOption, "Replacement");
  assert.deepEqual(await cases.findOne({ _id: caseIds[0] }), sourceBefore);
  pass("saving and recording preferences never approves a quotation or changes the repair case");

  const acceptedSaved = (await call("POST", "/", saveBody(1, { scenarioName: "Accepted quote comparison" }), tokens[0], 201)).comparison;
  await cases.updateOne({ _id: caseIds[1] }, { $set: { "quotations.0.validUntil": ago } });
  let historyAll = (await call("GET", "/")).comparisons;
  assert.equal(historyAll.find(item => item._id === acceptedSaved._id).sourceState, "Expired");
  await call("POST", "/", saveBody(1), tokens[0], 409);
  pass("expiry after preview blocks saving while preserving earlier saved scenario prices");
  await cases.updateOne({ _id: caseIds[0] }, { $set: { "quotations.0.status": "Superseded", "quotations.0.supersededAt": now } });
  await cases.updateOne({ _id: caseIds[0] }, { $push: { quotations: makeQuote({ version: 2, total: 3500 }) } });
  await call("POST", "/", saveBody(), tokens[0], 409);
  const revised = (await call("POST", "/preview", previewBody(0, { quotationVersion: 2 }))).comparison;
  assert.equal(revised.repairCost, 3500);
  historyAll = (await call("GET", "/")).comparisons;
  const old = historyAll.find(item => item._id === saved1._id);
  assert.equal(old.repairCost, 2500); assert.equal(old.sourceState, "Superseded");
  pass("revised quotations require the new version and flag saved comparisons without rewriting their history");
  await cases.deleteOne({ _id: caseIds[0] });
  historyAll = (await call("GET", "/")).comparisons;
  assert.equal(historyAll.find(item => item._id === saved1._id).sourceState, "Unavailable");
  pass("deleted source cases leave saved snapshots visible with an unavailable-source warning");
  await User.updateOne({ _id: userIds[0] }, { $set: { role: "Manager" } });
  await call("GET", "/", undefined, tokens[0], 403);
  await User.updateOne({ _id: userIds[0] }, { $set: { role: "Customer", isActive: false } });
  await call("POST", "/preview", previewBody(9), tokens[0], 403);
  await User.updateOne({ _id: userIds[0] }, { $set: { isActive: true } });
  pass("database role and account-state changes immediately affect existing tokens");
  await call("DELETE", `/${saved1._id}`);
  assert.equal(await CostComparison.exists({ _id: saved1._id }), null);
  await call("DELETE", `/${saved1._id}`, undefined, tokens[0], 404);
  pass("owners can delete their saved scenarios without changing other scenarios");
  console.log(`All ${checks} cost-comparison API checks passed.`);
}

main().catch(error => { console.error("TEST FAILED:", error.message); process.exitCode = 1; })
  .finally(async () => {
    try {
      if (server) await new Promise(resolve => server.close(resolve));
      if (connected) {
        await CostComparison.deleteMany({ customer: { $in: userIds } });
        await mongoose.connection.db.collection("repaircases").deleteMany({ _id: { $in: caseIds } });
        await User.deleteMany({ _id: { $in: userIds } });
        console.log("Temporary F8 test records removed from the isolated F8 test database.");
      }
    } catch (error) { console.error("Test cleanup failed:", error.message); process.exitCode = 1; }
    await mongoose.disconnect();
  });
