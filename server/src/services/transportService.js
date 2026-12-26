const mongoose = require("mongoose");
const User = require("../models/User");
const TransportTask = require("../models/TransportTask");
const LoanAgreement = require("../models/LoanAgreement");
const LoanDevice = require("../models/LoanDevice");
const { receiveLoanReturn } = require("./loanReturnService");
const { collection, loadSource, lockSource } = require("./transportSources");
const rules = require("./transportRules");
function id(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) rules.fail(`Invalid ${label} ID.`);
  return new mongoose.Types.ObjectId(String(value));
}
async function actorFor(actorId, allowed, session) {
  const user = await User.findById(id(actorId, "user")).session(session || null);
  if (!user || !user.isActive || !allowed.includes(user.role) || (user.role === "Customer" && !user.isEmailVerified)) rules.fail("Your account cannot perform this transport action.", 403);
  return user;
}
function scope(user) {
  if (rules.MANAGERS.includes(user.role)) return {};
  return user.role === "Customer" ? { customer: user._id } : { assignedTo: user._id };
}
function checkTask(task, input) {
  rules.expectedVersion(input.expectedVersion);
  if (task.__v !== input.expectedVersion || task.status !== "Pending") rules.fail("Task changed or is no longer pending. Refresh it first.", 409);
  if (task.history.length >= 200) rules.fail("Task history limit reached. Contact the manager.", 409);
}
async function transaction(run) {
  await TransportTask.init();
  await LoanAgreement.init();
  await LoanDevice.init();
  return mongoose.connection.transaction(run);
}
async function createTask(actorId, input) {
  rules.only(input, ["type", "sourceId", "contact", "location"]);
  if (!rules.TYPES.includes(input.type)) rules.fail("Choose a supported transport task type.");
  const sourceId = id(input.sourceId, "source"), contact = rules.contact(input.contact), location = rules.location(input.location);
  return transaction(async session => {
    const user = await actorFor(actorId, ["Customer"], session);
    const source = await loadSource(input.type, sourceId, user._id, session);
    if (source.restriction) rules.fail(source.restriction, 409);
    const now = new Date();
    await lockSource(input.type, source, session, false, null, now, user._id);
    const [task] = await TransportTask.create([{ customer: user._id, type: input.type, sourceId, sourceFamily: input.type.startsWith("Repair") ? "Repair" : "Loan",
      sourceLabel: source.sourceLabel, deviceLabel: source.deviceLabel, contact, location,
      history: [{ action: "Requested", actor: user._id, at: now, notes: "Customer confirmed the address and pin." }] }], { session });
    return task.toObject();
  });
}
async function assignTask(actorId, taskId, input) {
  rules.only(input, ["expectedVersion", "deliveryStaffId"]);
  const target = id(input.deliveryStaffId, "Delivery Staff");
  return transaction(async session => {
    const user = await actorFor(actorId, rules.MANAGERS, session);
    const task = await TransportTask.findById(id(taskId, "task")).session(session);
    if (!task) rules.fail("Transport task not found.", 404);
    checkTask(task, input);
    const staff = await User.findOne({ _id: target, role: "Delivery Staff", isActive: true }).session(session);
    if (!staff) rules.fail("Choose an active Delivery Staff account.");
    const source = await loadSource(task.type, task.sourceId, task.customer, session);
    if (source.restriction) rules.fail(source.restriction, 409);
    if (String(task.assignedTo) === String(target)) return task.toObject();
    const now = new Date();
    await lockSource(task.type, source, session, false, task._id, now, user._id);
    task.assignedTo = target;
    task.history.push({ action: "Assigned", actor: user._id, assignedTo: target, at: now, notes: "Assigned by manager." });
    await task.save({ session });
    return task.toObject();
  });
}
async function completeTask(actorId, taskId, input) {
  rules.only(input, ["expectedVersion", "notes"]);
  const notes = rules.text(input.notes, "Completion notes", 1000, false);
  return transaction(async session => {
    const user = await actorFor(actorId, ["Delivery Staff"], session);
    const task = await TransportTask.findOne({ _id: id(taskId, "task"), assignedTo: user._id }).session(session);
    if (!task) rules.fail("Assigned transport task not found.", 404);
    checkTask(task, input);
    const customer = await User.exists({ _id: task.customer, role: "Customer", isActive: true }).session(session);
    if (!customer) rules.fail("The customer account needs manager review before completion.", 409);
    const source = await loadSource(task.type, task.sourceId, task.customer, session, true);
    if (source.restriction) rules.fail(source.restriction, 409);
    const now = new Date();
    await lockSource(task.type, source, session, true, task._id, now, user._id);
    if (task.type === "LoanCollection") {
      // Reuse F4. Receipt and task completion either both commit or both roll back.
      await receiveLoanReturn({ agreementId: task.sourceId, actorId: user._id, session });
    }
    task.status = "Completed"; task.completedAt = now; task.completedBy = user._id;
    task.history.push({ action: "Completed", actor: user._id, at: now, notes });
    await task.save({ session });
    return task.toObject();
  });
}
async function cancelTask(actorId, taskId, input) {
  rules.only(input, ["expectedVersion", "reason"]);
  const reason = rules.text(input.reason, "Cancellation reason", 1000);
  return transaction(async session => {
    const user = await actorFor(actorId, rules.MANAGERS, session);
    const task = await TransportTask.findById(id(taskId, "task")).session(session);
    if (!task) rules.fail("Transport task not found.", 404);
    checkTask(task, input);
    task.status = "Cancelled"; task.active = false; task.cancelledAt = new Date(); task.cancellationReason = reason;
    task.history.push({ action: "Cancelled", actor: user._id, at: task.cancelledAt, notes: reason });
    await task.save({ session }); return task.toObject();
  });
}
async function listTasks(actorId, query) {
  const user = await actorFor(actorId, rules.ROLES), { page, limit, status } = rules.pagination(query);
  const filter = { ...scope(user), ...(status === "All" ? {} : { status }) };
  const [tasks, total] = await Promise.all([
    TransportTask.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate("assignedTo", "fullName").lean(),
    TransportTask.countDocuments(filter),
  ]);
  return { tasks, page, limit, total };
}
async function getTask(actorId, taskId) {
  const user = await actorFor(actorId, rules.ROLES);
  const task = await TransportTask.findOne({ _id: id(taskId, "task"), ...scope(user) }).populate("assignedTo", "fullName").lean();
  if (!task) rules.fail("Transport task not found.", 404);
  return task;
}
async function deliveryStaff(actorId) {
  await actorFor(actorId, rules.MANAGERS);
  return User.find({ role: "Delivery Staff", isActive: true }).select("fullName").sort({ fullName: 1 }).lean();
}
async function taskOptions(actorId) {
  const user = await actorFor(actorId, ["Customer"]);
  const repairs = await collection("repaircases").find({ customerUser: user._id }, { projection: { _id: 1 } }).toArray();
  const loans = await LoanAgreement.find({ customer: user._id, closedAt: null }).select("_id").lean();
  const existing = await TransportTask.find({ customer: user._id, active: true }).select("type sourceId status").lean();
  const options = [];
  for (const [records, types] of [[repairs, ["RepairPickup", "RepairReturn"]], [loans, ["LoanDelivery", "LoanCollection"]]]) {
    for (const record of records) for (const type of types) {
      const source = await loadSource(type, record._id, user._id);
      const duplicate = existing.some(task => (task.type === type || task.status === "Pending") && String(task.sourceId) === String(record._id));
      options.push({ sourceId: record._id, type, sourceLabel: source.sourceLabel, deviceLabel: source.deviceLabel,
        eligible: !duplicate && !source.restriction, reason: duplicate ? "A task already exists for this handover." : source.restriction });
    }
  }
  return options;
}
module.exports = { createTask, assignTask, completeTask, cancelTask, listTasks, getTask, deliveryStaff, taskOptions };
