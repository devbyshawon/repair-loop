const MAX_AMOUNT = 1_000_000_000_000;
const PREFERENCES = ["Undecided", "Repair", "Replacement"];

function comparisonError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function amountInCents(value, label, allowZero = true) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 ||
      (!allowZero && value === 0) || value > MAX_AMOUNT ||
      !/^\d+(?:\.\d{1,2})?$/.test(String(value))) {
    throw comparisonError(400, `${label} must be ${allowZero ? "a non-negative" : "a positive"} BDT amount with at most two decimal places (maximum ${MAX_AMOUNT}).`);
  }
  return Math.round(value * 100);
}

function calculateComparison(repairCost, replacementPrice, budget) {
  const repair = amountInCents(repairCost, "Repair cost");
  const replacement = amountInCents(replacementPrice, "Replacement price", false);
  const available = amountInCents(budget, "Budget");
  return {
    repairCost: repair / 100, replacementPrice: replacement / 100, budget: available / 100,
    priceDifference: (replacement - repair) / 100,
    repairPercentage: Math.round((repair / replacement) * 10000) / 100,
    repairFitsBudget: repair <= available, replacementFitsBudget: replacement <= available,
    cheaperOption: repair === replacement ? "Equal" : repair < replacement ? "Repair" : "Replacement",
  };
}

function currentQuotation(record, now = new Date()) {
  const quote = record?.quotations?.at(-1);
  if (!quote || record.diagnosis?.unrepairable || quote.supersededAt ||
      !["Pending", "Accepted"].includes(quote.status) ||
      !Number.isSafeInteger(quote.version) || quote.version < 1 ||
      !quote.validUntil || !quote.createdAt ||
      !Number.isFinite(new Date(quote.validUntil).getTime()) ||
      !Number.isFinite(new Date(quote.createdAt).getTime()) ||
      new Date(quote.validUntil) <= now || new Date(quote.createdAt) > now) return null;
  try { amountInCents(quote.total, "Quotation total"); }
  catch { return null; }
  return quote;
}

function quotationSummary(record, quote) {
  return {
    repairCaseId: record._id, caseNumber: record.caseNumber,
    device: { category: record.device?.category || "", brand: record.device?.brand || "", model: record.device?.model || "" },
    version: quote.version, total: quote.total, status: quote.status,
    issuedAt: quote.createdAt, validUntil: quote.validUntil, scope: quote.scope || "",
  };
}

function sourceState(scenario, record, now = new Date()) {
  if (!record) return "Unavailable";
  if (record.diagnosis?.unrepairable) return "Unrepairable";
  const current = record.quotations?.at(-1);
  if (!current || current.version !== scenario.quotation.version || current.supersededAt ||
      current.total !== scenario.quotation.total || current.status === "Superseded") return "Superseded";
  if (current.status === "Rejected") return "Rejected";
  return currentQuotation(record, now) ? "Current" : "Expired";
}

function requireObject(input, allowed) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !allowed.includes(key))) {
    throw comparisonError(400, "Supply only the supported comparison fields.");
  }
}

function normalizeName(value) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100) {
    throw comparisonError(400, "Scenario name must contain 1 to 100 characters.");
  }
  return value.trim();
}

function normalizePreference(value) {
  if (!PREFERENCES.includes(value)) throw comparisonError(400, "Choose Undecided, Repair or Replacement.");
  return value;
}

module.exports = { MAX_AMOUNT, PREFERENCES, comparisonError, amountInCents, calculateComparison,
  currentQuotation, quotationSummary, sourceState, requireObject, normalizeName, normalizePreference };
