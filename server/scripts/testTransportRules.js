const assert = require("node:assert/strict");
const r = require("../src/services/transportRules");
const { createReverseGeocoder } = require("../src/services/transportGeocoding");
let count = 0;
function check(name, test) { test(); count++; console.log(`PASS: ${name}`); }
const now = new Date("2026-12-17T12:00:00Z"), past = new Date("2026-12-16T12:00:00Z");
const quote = { version: 1, status: "Accepted", total: 2500 };
const checks = ["Power-on and charging", "Core functionality", "Final visual inspection"].map(name => ({ name, result: "Pass", notes: "Checked" }));
const record = { customerUser: "customer", status: "Ready for return", intake: { receivedAt: past }, quotations: [quote],
  execution: { outcome: "Repaired", closedAt: past, readyForReturnAt: past, progress: 100, tasks: [{ status: "Done" }],
    checks, workRevision: 2, checksWorkRevision: 2, checksQuotationVersion: 1 } };
const paid = { customer: "customer", quotationVersion: 1, currency: "BDT", status: "Paid", totalAmountPaisa: 250000, paidAmountPaisa: 250000, outstandingAmountPaisa: 0 };
const cloned = () => structuredClone(record);
const rejects = f => assert.throws(f, error => error.statusCode === 400);
check("coordinates include zero and reject malformed or out-of-range inputs", () => {
  assert.deepEqual(r.coordinates({ latitude: 0, longitude: 0 }), { latitude: 0, longitude: 0 });
  for (const value of [NaN, Infinity, "23", null, 91]) rejects(() => r.coordinates({ latitude: value, longitude: 90 }));
  rejects(() => r.coordinates({ latitude: 23, longitude: 181 }));
});
check("addresses require an explicit confirmation and valid contact details", () => {
  assert.equal(r.location({ latitude: 23, longitude: 90, address: "  Demo Road  ", confirmed: true }).address, "Demo Road");
  rejects(() => r.location({ latitude: 23, longitude: 90, address: "Road", confirmed: false }));
  rejects(() => r.contact({ name: "Test", phone: "abc" }));
  assert.equal(r.contact({ name: "Test", phone: "+8801700000000" }).phone, "+8801700000000");
});
check("unsupported fields and forged identity/audit fields are rejected", () => {
  rejects(() => r.only({ completedBy: "forged" }, ["notes"])); rejects(() => r.only([], []));
});
check("pickup is limited to a submitted pickup case before centre receipt", () => {
  const pickup = { customerUser: "customer", status: "Submitted", intake: { method: "Pickup" } };
  assert.equal(r.repairRestriction("RepairPickup", pickup), "");
  for (const changes of [{ status: "Received" }, { intake: { method: "Walk-in" } }, { transport: { pickupCompletedAt: past } }])
    assert.ok(r.repairRestriction("RepairPickup", { ...pickup, ...changes }));
});
check("a fully checked repaired case and settled invoice permit return", () => assert.equal(r.repairRestriction("RepairReturn", record, [paid], now), ""));
check("failed, missing and stale quality results block successful-repair return", () => {
  for (const change of [e => e.checks[0].result = "Fail", e => e.checks.pop(), e => e.checks[0].notes = "",
    e => e.checksWorkRevision = 1, e => e.checksQuotationVersion = 2, e => e.progress = 90, e => e.tasks[0].status = "Pending"]) {
    const item = cloned(); change(item.execution); assert.ok(r.repairRestriction("RepairReturn", item, [paid], now));
  }
});
check("an unpaid balance and inconsistent financial records block return", () => {
  for (const patch of [{ outstandingAmountPaisa: 100, paidAmountPaisa: 249900 }, { customer: "other" }, { currency: "USD" },
    { totalAmountPaisa: -1 }, { outstandingAmountPaisa: 0, paidAmountPaisa: 1 }]) assert.ok(r.repairRestriction("RepairReturn", record, [{ ...paid, ...patch }], now));
});
check("a missing or void invoice cannot bypass a billable accepted quotation", () => {
  assert.ok(r.repairRestriction("RepairReturn", record, [], now));
  assert.ok(r.repairRestriction("RepairReturn", record, [{ ...paid, status: "Void" }], now));
});
check("every applicable invoice must be settled, including older revisions", () => {
  assert.ok(r.repairRestriction("RepairReturn", record, [paid, { ...paid, quotationVersion: 2, paidAmountPaisa: 0, outstandingAmountPaisa: 250000 }], now));
});
check("zero-cost repairs do not require an online payment", () => {
  const item = cloned(); item.quotations[0].total = 0; assert.equal(r.repairRestriction("RepairReturn", item, [], now), "");
});
check("a rejected quotation permits unrepaired return after receipt", () => {
  const item = { customerUser: "customer", status: "Quotation rejected", intake: { receivedAt: past }, quotations: [{ status: "Rejected", respondedAt: past }] };
  assert.equal(r.repairRestriction("RepairReturn", item, [], now), "");
  assert.ok(r.repairRestriction("RepairReturn", { ...item, intake: {} }, [], now));
});
check("unsuccessful repair closure permits return without disguising failed checks", () => {
  const item = cloned(); item.status = "Repair unsuccessful"; item.execution.outcome = "Unsuccessful"; item.execution.outcomeReason = "Board cannot be repaired";
  item.execution.checks[0].result = "Fail"; assert.equal(r.repairRestriction("RepairReturn", item, [paid], now), "");
  item.execution.outcomeReason = ""; assert.ok(r.repairRestriction("RepairReturn", item, [paid], now));
});
check("both F1 and F5 documented unrepairable outcomes permit return", () => {
  const first = { customerUser: "customer", status: "Closed - unrepairable", intake: { receivedAt: past }, diagnosis: { unrepairable: true, unrepairableReason: "Severe damage" } };
  assert.equal(r.repairRestriction("RepairReturn", first, [], now), "");
  const second = cloned(); second.status = "Closed - unrepairable"; second.execution.outcome = "Unrepairable"; second.execution.outcomeReason = "Damaged board";
  assert.equal(r.repairRestriction("RepairReturn", second, [paid], now), "");
});
check("delivered repairs and future receipt dates cannot be returned again", () => {
  const item = cloned(); item.transport = { returnDeliveredAt: past }; assert.ok(r.repairRestriction("RepairReturn", item, [paid], now));
  delete item.transport; item.intake.receivedAt = new Date("2027-01-01"); assert.ok(r.repairRestriction("RepairReturn", item, [paid], now));
});
const agreement = { _id: "loan", customer: "customer", device: "device", status: "Reserved", approvedAt: past };
const device = { activeLoan: "loan", status: "Reserved" };
const request = { status: "Approved", loanAgreement: "loan", customer: "customer", device: "device" };
check("a matching approved loan can request delivery while reserved", () => {
  assert.equal(r.loanRestriction("LoanDelivery", agreement, device, request, false, now), "");
  assert.ok(r.loanRestriction("LoanDelivery", agreement, device, { ...request, status: "Pending" }, false, now));
});
check("delivery completion requires issue and due-date details from F4", () => {
  assert.ok(r.loanRestriction("LoanDelivery", agreement, device, request, true, now));
  const issued = { ...agreement, status: "Issued", issuedAt: past, dueDate: new Date("2026-12-20"), handoverCondition: { condition: "Good" } };
  assert.equal(r.loanRestriction("LoanDelivery", issued, { ...device, status: "Issued" }, request, true, now), "");
});
check("direct and customer-requested loan collections require a still-issued device", () => {
  for (const status of ["Issued", "ReturnRequested"]) assert.equal(r.loanRestriction("LoanCollection", { ...agreement, status, issuedAt: past }, { ...device, status: "Issued" }, request, false, now), "");
  assert.ok(r.loanRestriction("LoanCollection", { ...agreement, status: "AwaitingInspection", issuedAt: past }, { ...device, status: "AwaitingInspection" }, request, false, now));
});
check("a foreign active loan cannot authorise delivery or collection", () => {
  assert.ok(r.loanRestriction("LoanDelivery", agreement, { ...device, activeLoan: "other" }, request));
});
check("pagination and optimistic task versions reject invalid inputs", () => {
  assert.deepEqual(r.pagination({}), { page: 1, limit: 10, status: "All" });
  for (const query of [{ page: "0" }, { limit: "101" }, { page: "1.2" }, { status: "Issued" }, { customer: "other" }]) rejects(() => r.pagination(query));
  rejects(() => r.expectedVersion("1")); rejects(() => r.expectedVersion(-1));
});
async function geocoding() {
  let calls = 0;
  const reverse = createReverseGeocoder({ apiKey: () => "test-secret", fetchImpl: async url => {
    calls++; assert.equal(url.origin, "https://api.geoapify.com"); assert.equal(url.searchParams.get("format"), "json");
    return { ok: true, json: async () => ({ results: [{ formatted: "Demo Road, Dhaka" }] }) };
  } });
  const point = { latitude: 23.8103, longitude: 90.4125 };
  assert.equal((await reverse(point)).address, "Demo Road, Dhaka"); await reverse(point); assert.equal(calls, 1);
  count++; console.log("PASS: Geoapify requests use fixed endpoints, safe parameters and cached address suggestions");
  for (const [config, expected] of [
    [{ apiKey: () => "" }, 503],
    [{ apiKey: () => "test-secret", fetchImpl: async () => { throw new Error("secret provider URL"); } }, 502],
    [{ apiKey: () => "test-secret", fetchImpl: async () => ({ ok: false }) }, 502],
    [{ apiKey: () => "test-secret", fetchImpl: async () => ({ ok: true, json: async () => ({ results: [] }) }) }, 404],
  ]) await assert.rejects(createReverseGeocoder(config)(point), error => error.statusCode === expected && !error.message.includes("test-secret") && !error.message.includes("secret provider URL"));
  count++; console.log("PASS: missing keys, provider failures and empty results return safe errors without exposing secrets");
  console.log(`All ${count} transport rule/provider checks passed.`);
}
geocoding().catch(error => { console.error("TEST FAILED:", error.message); process.exitCode = 1; });
