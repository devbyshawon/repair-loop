const TYPES = ["RepairPickup", "RepairReturn", "LoanDelivery", "LoanCollection"];
const MANAGERS = ["Manager", "Admin"];
const ROLES = ["Customer", ...MANAGERS, "Delivery Staff"];
const REQUIRED_CHECKS = ["power-on and charging", "core functionality", "final visual inspection"];
function fail(message, statusCode = 400) { throw Object.assign(new Error(message), { statusCode }); }
function only(input, keys) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !keys.includes(key))) fail("Supply only the supported task fields.");
}
function text(value, label, max, required = true) {
  if (!required && value === undefined) return "";
  if (typeof value !== "string" || value.trim().length > max || (required && !value.trim())) fail(`${label} must contain ${required ? 1 : 0} to ${max} characters.`);
  return value.trim();
}
function coordinates(input) {
  only(input, ["latitude", "longitude"]);
  const { latitude, longitude } = input;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) fail("Choose valid latitude and longitude coordinates.");
  return { latitude, longitude };
}
function location(input) {
  only(input, ["latitude", "longitude", "address", "confirmed"]);
  const point = coordinates({ latitude: input.latitude, longitude: input.longitude });
  if (input.confirmed !== true) fail("Confirm that the address matches your selected pin.");
  return { ...point, address: text(input.address, "Confirmed address", 1000), confirmed: true };
}
function contact(input) {
  only(input, ["name", "phone"]);
  const name = text(input.name, "Contact name", 100), phone = text(input.phone, "Contact phone", 20);
  if (name.length < 2 || !/^\+?[0-9]{7,15}$/.test(phone)) fail("Provide a contact name and a phone number with 7 to 15 digits.");
  return { name, phone };
}
const dateValid = (value, now = new Date()) => Boolean(value && Number.isFinite(new Date(value).getTime()) && new Date(value) <= now);
const latest = record => record.quotations?.at(-1);
function invoiceRestriction(record, invoices) {
  const current = latest(record);
  const active = invoices.filter(invoice => invoice.status !== "Void");
  for (const invoice of active) {
    const fields = [invoice.totalAmountPaisa, invoice.paidAmountPaisa, invoice.outstandingAmountPaisa];
    if (String(invoice.customer) !== String(record.customerUser) || invoice.currency !== "BDT" ||
        !["Issued", "Partially Paid", "Paid"].includes(invoice.status) ||
        fields.some(value => !Number.isSafeInteger(value) || value < 0) ||
        invoice.paidAmountPaisa + invoice.outstandingAmountPaisa !== invoice.totalAmountPaisa) return "The linked invoice needs financial review before return delivery.";
    if (invoice.outstandingAmountPaisa !== 0) return "Settle every applicable invoice balance before repair-device return.";
  }
  if (current?.status === "Accepted") {
    if (typeof current.total !== "number" || !Number.isFinite(current.total) || current.total < 0) return "The accepted quotation total needs review.";
    if (current.total > 0 && !active.some(invoice => invoice.quotationVersion === current.version)) return "Issue and settle the invoice for the accepted quotation before return delivery.";
  }
  return "";
}
function repairRestriction(type, record, invoices = [], now = new Date()) {
  if (!record.customerUser) return "Link the case to a Customer account first.";
  if (type === "RepairPickup") {
    return record.intake?.method === "Pickup" && record.status === "Submitted" && !record.intake?.receivedAt && !record.transport?.pickupCompletedAt
      ? "" : "Pickup requires a submitted pickup case that has not reached the centre.";
  }
  if (type !== "RepairReturn") return "Invalid repair transport type.";
  if (record.transport?.returnDeliveredAt) return "This repair device has already been delivered back.";
  if (!dateValid(record.intake?.receivedAt, now)) return "Confirm actual receipt at the centre through F1 first.";
  const execution = record.execution || {}, quote = latest(record);
  let eligible = false;
  if (record.status === "Ready for return" && execution.outcome === "Repaired") {
    const checks = execution.checks || [];
    const names = checks.map(check => String(check.name || "").trim().toLowerCase().replace(/\s+/g, " "));
    eligible = !record.diagnosis?.unrepairable && quote?.status === "Accepted" && !quote.supersededAt &&
      Number.isSafeInteger(quote.version) && quote.version > 0 &&
      dateValid(execution.closedAt, now) && dateValid(execution.readyForReturnAt, now) &&
      execution.progress === 100 && Boolean(execution.tasks?.length) && execution.tasks.every(task => task.status === "Done") &&
      Number.isSafeInteger(execution.checksWorkRevision) && execution.checksWorkRevision === (execution.workRevision || 0) &&
      execution.checksQuotationVersion === quote.version && REQUIRED_CHECKS.every(name => names.includes(name)) &&
      checks.length <= 50 && checks.every(check => check.result === "Pass" && typeof check.notes === "string" && check.notes.trim());
  } else if (record.status === "Quotation rejected") {
    eligible = quote?.status === "Rejected" && !quote.supersededAt && dateValid(quote.respondedAt, now);
  } else if (record.status === "Repair unsuccessful") {
    eligible = execution.outcome === "Unsuccessful" && dateValid(execution.closedAt, now) && Boolean(execution.outcomeReason?.trim());
  } else if (record.status === "Closed - unrepairable") {
    eligible = Boolean((record.diagnosis?.unrepairable && record.diagnosis.unrepairableReason?.trim()) ||
      (execution.outcome === "Unrepairable" && dateValid(execution.closedAt, now) && execution.outcomeReason?.trim()));
  }
  if (!eligible) return "Repair return requires passed current quality checks, a rejected quotation, or a documented unsuccessful/unrepairable closure.";
  return invoiceRestriction(record, invoices);
}
function loanRestriction(type, agreement, device, request, completing = false, now = new Date()) {
  if (agreement.closedAt || agreement.receivedAt || !device || String(device.activeLoan) !== String(agreement._id)) return "The device is not held by this open loan agreement.";
  if (type === "LoanDelivery") {
    if (!["Reserved", "Issued"].includes(agreement.status) || agreement.status !== device.status || !request ||
        request.status !== "Approved" || String(request.loanAgreement) !== String(agreement._id) ||
        String(request.customer) !== String(agreement.customer) || String(request.device) !== String(agreement.device)) return "Loan delivery requires a matching approved and reserved/issued loan.";
    if (completing && (agreement.status !== "Issued" || !dateValid(agreement.issuedAt, now) || !dateValid(agreement.approvedAt, now) ||
        !agreement.dueDate || !Number.isFinite(new Date(agreement.dueDate).getTime()) || new Date(agreement.dueDate) <= new Date(agreement.issuedAt) || !agreement.handoverCondition)) return "Record device issue, due date and handover through F4 before completing delivery.";
    return "";
  }
  if (type === "LoanCollection") {
    return ["Issued", "ReturnRequested"].includes(agreement.status) && device.status === "Issued" && dateValid(agreement.issuedAt, now)
      ? "" : "Only an issued loan that has not reached the centre can be collected.";
  }
  return "Invalid loan transport type.";
}
function expectedVersion(value) {
  if (!Number.isSafeInteger(value) || value < 0) fail("Provide the current task version as a non-negative integer.");
  return value;
}
function pagination(query) {
  if (Object.keys(query).some(key => !["page", "limit", "status"].includes(key))) fail("Unsupported task filter.");
  const number = (value, fallback, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > max) fail("Invalid pagination settings.");
    return Number(value);
  };
  const status = query.status ?? "All";
  if (!["All", "Pending", "Completed", "Cancelled"].includes(status)) fail("Invalid task status filter.");
  return { page: number(query.page, 1, 1000000), limit: number(query.limit, 10, 100), status };
}
module.exports = { TYPES, ROLES, MANAGERS, fail, only, text, coordinates, location, contact,
  dateValid, repairRestriction, invoiceRestriction, loanRestriction, expectedVersion, pagination };
