const mongoose = require("mongoose");
const LoanAgreement = require("../models/LoanAgreement");
const LoanDevice = require("../models/LoanDevice");
const LoanRequest = require("../models/LoanRequest");
const { repairRestriction, loanRestriction, fail } = require("./transportRules");
const collection = name => mongoose.connection.db.collection(name);
const CASE_PROJECTION = { caseNumber: 1, customerUser: 1, "device.category": 1, "device.brand": 1, "device.model": 1,
  intake: 1, diagnosis: 1, quotations: { $slice: -1 }, execution: 1, status: 1, transport: 1, __v: 1 };
// These are F1/F5/F7's actual collections, not alternate models or copied workflows.
async function loadSource(type, sourceId, customer, session, completing = false) {
  if (type.startsWith("Repair")) {
    const record = await collection("repaircases").findOne({ _id: sourceId, ...(customer ? { customerUser: customer } : {}) }, { session, projection: CASE_PROJECTION });
    if (!record) fail("Repair case not found.", 404);
    const invoices = type === "RepairReturn" ? await collection("invoices").find({ repairCase: sourceId }, { session,
      projection: { repairCase: 1, customer: 1, quotationVersion: 1, currency: 1, status: 1, totalAmountPaisa: 1, paidAmountPaisa: 1, outstandingAmountPaisa: 1 } }).toArray() : [];
    return { record, invoices, customer: record.customerUser, sourceLabel: record.caseNumber,
      deviceLabel: [record.device?.brand, record.device?.model].filter(Boolean).join(" ") || record.device?.category || "Repair device",
      restriction: repairRestriction(type, record, invoices) };
  }
  const agreement = await LoanAgreement.findOne({ _id: sourceId, ...(customer ? { customer } : {}) }).session(session || null).lean();
  if (!agreement) fail("Loan agreement not found.", 404);
  const device = await LoanDevice.findById(agreement.device).session(session || null).lean();
  const request = await LoanRequest.findById(agreement.request).session(session || null).lean();
  return { record: agreement, device, customer: agreement.customer, sourceLabel: device?.deviceCode || String(agreement._id),
    deviceLabel: device?.name || "Loan device", restriction: loanRestriction(type, agreement, device, request, completing) };
}

async function lockSource(type, source, session, completed, taskId, at, actor) {
  const { record } = source;
  if (type.startsWith("Repair")) {
    const updates = { updatedAt: at };
    if (completed && type === "RepairPickup") Object.assign(updates, { "transport.pickupCompletedAt": at,
      "transport.pickupTask": taskId, "transport.pickupCompletedBy": actor });
    if (completed && type === "RepairReturn") Object.assign(updates, { "transport.returnDeliveredAt": at,
      "transport.returnTask": taskId, "transport.returnDeliveredBy": actor,
      "transport.deliveredOutcome": record.execution?.outcome || (record.status === "Quotation rejected" ? "QuotationRejected" : "Unrepairable"),
      "transport.quotationVersion": record.quotations?.at(-1)?.version ?? null,
      "transport.warrantyTerms": record.execution?.outcome === "Repaired" ? record.quotations?.at(-1)?.warrantyTerms || "" : "",
      "transport.warrantyDurationDays": record.execution?.outcome === "Repaired" ? record.quotations?.at(-1)?.warrantyDurationDays ?? null : null,
      "transport.repairScope": record.quotations?.at(-1)?.scope || "" });
    const result = await collection("repaircases").updateOne({ _id: record._id, __v: record.__v ?? { $exists: false } },
      { $set: updates, $inc: { __v: 1 } }, { session });
    if (result.matchedCount !== 1) fail("Repair case changed. Refresh before continuing.", 409);
    for (const invoice of source.invoices) {
      if (invoice.status === "Void") continue;
      const result = await collection("invoices").updateOne({ _id: invoice._id, status: invoice.status,
        outstandingAmountPaisa: invoice.outstandingAmountPaisa, paidAmountPaisa: invoice.paidAmountPaisa,
        totalAmountPaisa: invoice.totalAmountPaisa }, { $inc: { transportCheckVersion: 1 } }, { session });
      if (result.matchedCount !== 1) fail("Invoice changed. Refresh before continuing.", 409);
    }
  } else {
    const result = await LoanAgreement.updateOne({ _id: record._id, status: record.status, closedAt: null },
      { $inc: { __v: 1 } }, { session });
    if (result.matchedCount !== 1) fail("Loan changed. Refresh before continuing.", 409);
  }
}
module.exports = { collection, CASE_PROJECTION, loadSource, lockSource };
