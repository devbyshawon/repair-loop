const assert = require("node:assert/strict");
const { calculateComparison, currentQuotation, sourceState, normalizePreference, normalizeName,
  requireObject, amountInCents } = require("../src/services/costComparisonRules");
let checks = 0;
function check(name, run) { run(); checks += 1; console.log(`PASS: ${name}`); }
const now = new Date("2026-12-11T12:00:00Z");
const quote = { version: 1, status: "Pending", total: 2500, createdAt: new Date("2026-12-10"), validUntil: new Date("2026-12-12") };
const record = { quotations: [quote], diagnosis: { unrepairable: false } };
const bad = run => assert.throws(run, error => error.statusCode === 400);
check("repair savings and repair percentage use the correct formula", () => {
  assert.deepEqual(calculateComparison(2500, 10000, 4000), { repairCost: 2500, replacementPrice: 10000, budget: 4000,
    priceDifference: 7500, repairPercentage: 25, repairFitsBudget: true, replacementFitsBudget: false, cheaperOption: "Repair" });
});
check("replacement can be cheaper and a percentage above 100 is retained", () => {
  const result = calculateComparison(5000, 2000, 2000);
  assert.equal(result.cheaperOption, "Replacement"); assert.equal(result.priceDifference, -3000); assert.equal(result.repairPercentage, 250);
  assert.equal(result.repairFitsBudget, false); assert.equal(result.replacementFitsBudget, true);
});
check("equal prices and exact budget boundaries are supported", () => {
  const result = calculateComparison(2500, 2500, 2500);
  assert.equal(result.cheaperOption, "Equal"); assert.equal(result.priceDifference, 0);
  assert.equal(result.repairFitsBudget, true); assert.equal(result.replacementFitsBudget, true);
});
check("neither option fits an insufficient budget", () => {
  const result = calculateComparison(2500, 10000, 1000);
  assert.equal(result.repairFitsBudget, false); assert.equal(result.replacementFitsBudget, false);
});
check("decimal currency uses cents and percentages are rounded to two places", () => {
  const result = calculateComparison(0.1, 0.3, 0.1);
  assert.equal(result.priceDifference, 0.2); assert.equal(result.repairPercentage, 33.33); assert.equal(result.repairFitsBudget, true);
});
check("a zero-cost repair and zero budget are valid", () => {
  const result = calculateComparison(0, 100, 0); assert.equal(result.repairPercentage, 0); assert.equal(result.repairFitsBudget, true);
});
check("zero replacement prices, negative amounts and invalid money are rejected", () => {
  for (const value of [0, -1, NaN, Infinity, "100", null, undefined, 1.001, 1000000000001]) bad(() => calculateComparison(100, value, 100));
  for (const value of [-1, NaN, Infinity, "100", null, undefined, 1.001]) bad(() => calculateComparison(100, 200, value));
});
check("large supported amounts remain safe in cents", () => {
  assert.equal(amountInCents(1000000000000, "Price"), 100000000000000);
  assert.equal(amountInCents(10000000000.29, "Price"), 1000000000029);
});
check("a pending quotation is usable before approval", () => assert.equal(currentQuotation(record, now), quote));
check("an accepted unexpired quotation is also usable", () => assert.ok(currentQuotation({ quotations: [{ ...quote, status: "Accepted" }] }, now)));
check("validity ends at the exact expiration time", () => assert.equal(currentQuotation(record, quote.validUntil), null));
check("an expired latest revision never falls back to an older quote", () => {
  assert.equal(currentQuotation({ quotations: [quote, { ...quote, version: 2, validUntil: now }] }, now), null);
});
check("rejected, superseded, malformed and future-issued quotes are excluded", () => {
  for (const patch of [{ status: "Rejected" }, { status: "Superseded" }, { supersededAt: now },
    { version: 0 }, { total: -1 }, { validUntil: "invalid" }, { createdAt: new Date("2026-12-13") }]) {
    assert.equal(currentQuotation({ quotations: [{ ...quote, ...patch }] }, now), null);
  }
});
check("missing quotations and unrepairable cases are excluded", () => {
  assert.equal(currentQuotation({}, now), null);
  assert.equal(currentQuotation({ ...record, diagnosis: { unrepairable: true } }, now), null);
});
check("saved snapshots distinguish current, expired and revised sources", () => {
  const scenario = { quotation: { version: 1, total: 2500 } };
  assert.equal(sourceState(scenario, record, now), "Current");
  assert.equal(sourceState(scenario, record, quote.validUntil), "Expired");
  assert.equal(sourceState(scenario, { quotations: [{ ...quote, version: 2 }] }, now), "Superseded");
  assert.equal(sourceState(scenario, { quotations: [{ ...quote, total: 3000 }] }, now), "Superseded");
});
check("saved snapshots distinguish rejected, missing and unrepairable sources", () => {
  const scenario = { quotation: { version: 1, total: 2500 } };
  assert.equal(sourceState(scenario, { quotations: [{ ...quote, status: "Rejected" }] }, now), "Rejected");
  assert.equal(sourceState(scenario, null, now), "Unavailable");
  assert.equal(sourceState(scenario, { ...record, diagnosis: { unrepairable: true } }, now), "Unrepairable");
});
check("scenario names are trimmed and bounded", () => {
  assert.equal(normalizeName("  Lower price  "), "Lower price");
  for (const value of ["", " ", "x".repeat(101), null]) bad(() => normalizeName(value));
});
check("only supported preferences and body fields are accepted", () => {
  for (const value of ["Undecided", "Repair", "Replacement"]) assert.equal(normalizePreference(value), value);
  for (const value of ["Approved", "repair", null]) bad(() => normalizePreference(value));
  bad(() => requireObject({ customer: "forged" }, ["budget"]));
  bad(() => requireObject([], ["budget"]));
});
console.log(`All ${checks} cost-comparison rule checks passed.`);
