const mongoose = require("mongoose");
const CostComparison = require("../models/CostComparison");
const { comparisonError, calculateComparison, currentQuotation, quotationSummary, sourceState,
  requireObject, normalizeName, normalizePreference } = require("./costComparisonRules");

// F1 owns this collection and its embedded quotation history. This adapter is read-only;
// it uses F1's actual collection/field names without registering a duplicate RepairCase model.
const cases = () => mongoose.connection.db.collection("repaircases");
const projection = { caseNumber: 1, "device.category": 1, "device.brand": 1, "device.model": 1,
  "diagnosis.unrepairable": 1, quotations: { $slice: -1 } };
function objectId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) throw comparisonError(400, `Invalid ${label} ID.`);
  return new mongoose.Types.ObjectId(String(value));
}
function ownerId(customerId) { return objectId(customerId, "customer"); }

async function listComparisonQuotations(customerId) {
  const records = await cases().find({ customerUser: ownerId(customerId) }, { projection }).toArray();
  const now = new Date();
  return records.flatMap(record => {
    const quote = currentQuotation(record, now);
    return quote ? [quotationSummary(record, quote)] : [];
  }).sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt) || String(a.repairCaseId).localeCompare(String(b.repairCaseId)));
}

async function previewComparison(customerId, input, saving = false) {
  requireObject(input, ["repairCaseId", "quotationVersion", "replacementPrice", "budget",
    ...(saving ? ["scenarioName", "preferredOption"] : [])]);
  const id = objectId(input.repairCaseId, "repair case");
  if (!Number.isSafeInteger(input.quotationVersion) || input.quotationVersion < 1) {
    throw comparisonError(400, "Provide the quotation version shown on the comparison page.");
  }
  // Validate money before querying; all calculations use the server's quoted total.
  calculateComparison(0, input.replacementPrice, input.budget);
  const record = await cases().findOne({ _id: id, customerUser: ownerId(customerId) }, { projection });
  if (!record) throw comparisonError(404, "Repair case not found.");
  const quote = currentQuotation(record);
  if (!quote || quote.version !== input.quotationVersion) {
    throw comparisonError(409, "The quotation changed or is no longer valid. Refresh quotations before comparing or saving.");
  }
  return { quotation: quotationSummary(record, quote),
    ...calculateComparison(quote.total, input.replacementPrice, input.budget) };
}

async function saveComparison(customerId, input) {
  // Validate the complete payload before storing any record.
  requireObject(input, ["repairCaseId", "quotationVersion", "replacementPrice", "budget", "scenarioName", "preferredOption"]);
  const scenarioName = normalizeName(input.scenarioName);
  const preferredOption = normalizePreference(input.preferredOption ?? "Undecided");
  const preview = await previewComparison(customerId, input, true);
  const { repairCaseId, ...quotation } = preview.quotation;
  const record = await CostComparison.create({ customer: ownerId(customerId), repairCase: repairCaseId,
    scenarioName, quotation, replacementPrice: preview.replacementPrice, budget: preview.budget, preferredOption });
  return { ...record.toObject(), ...calculateComparison(quotation.total, record.replacementPrice, record.budget), sourceState: "Current" };
}

function pagination(query) {
  if (Object.keys(query).some(key => !["page", "limit"].includes(key))) throw comparisonError(400, "Unsupported history filter.");
  const parse = (value, fallback, maximum) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > maximum) {
      throw comparisonError(400, "Invalid pagination settings.");
    }
    return Number(value);
  };
  return { page: parse(query.page, 1, 1_000_000), limit: parse(query.limit, 10, 100) };
}

async function listComparisons(customerId, query) {
  const { page, limit } = pagination(query);
  const customer = ownerId(customerId);
  const [records, total] = await Promise.all([
    CostComparison.find({ customer }).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    CostComparison.countDocuments({ customer }),
  ]);
  const sources = await cases().find({ customerUser: customer, _id: { $in: records.map(record => record.repairCase) } }, { projection }).toArray();
  const byId = new Map(sources.map(record => [String(record._id), record]));
  return { page, limit, total, comparisons: records.map(record => ({ ...record,
    ...calculateComparison(record.quotation.total, record.replacementPrice, record.budget),
    sourceState: sourceState(record, byId.get(String(record.repairCase))),
  })) };
}

async function changePreference(customerId, comparisonId, input) {
  requireObject(input, ["preferredOption"]);
  const preferredOption = normalizePreference(input.preferredOption);
  const record = await CostComparison.findOneAndUpdate({ _id: objectId(comparisonId, "comparison"), customer: ownerId(customerId) },
    { $set: { preferredOption } }, { returnDocument: "after", runValidators: true }).lean();
  if (!record) throw comparisonError(404, "Saved comparison not found.");
  return { _id: record._id, preferredOption: record.preferredOption };
}

async function deleteComparison(customerId, comparisonId) {
  const result = await CostComparison.deleteOne({ _id: objectId(comparisonId, "comparison"), customer: ownerId(customerId) });
  if (!result.deletedCount) throw comparisonError(404, "Saved comparison not found.");
}

module.exports = { listComparisonQuotations, previewComparison, saveComparison, listComparisons,
  changePreference, deleteComparison, pagination };
