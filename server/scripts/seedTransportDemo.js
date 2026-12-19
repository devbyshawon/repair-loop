// Local development demonstration only. Never creates production payments or assessments.
const mongoose = require("mongoose");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const User = require("../src/models/User");
const LoanDevice = require("../src/models/LoanDevice");
const LoanRequest = require("../src/models/LoanRequest");
const LoanAgreement = require("../src/models/LoanAgreement");
const { developmentUri } = require("./f15DevDatabase");

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => !["--new-example", "--reset-delivery-password"].includes(arg))) throw new Error("Supported options: --new-example, --reset-delivery-password.");
  await mongoose.connect(developmentUri());
  const customer = await User.findOne({ email: "loan.customer@example.test", role: "Customer", isActive: true, isEmailVerified: true });
  const manager = await User.findOne({ email: "loan.admin@example.test", role: { $in: ["Manager", "Admin"] }, isActive: true });
  if (!customer || !manager) throw new Error("The existing loan.customer@example.test and loan.admin@example.test accounts must be active and correctly configured. No roles are changed by this script.");
  const email = "loan.delivery@example.test", fullName = "F15 Demo Delivery Staff";
  const delivery = await User.findOne({ email });
  if (delivery && (delivery.role !== "Delivery Staff" || delivery.authProvider !== "local" || delivery.fullName !== fullName || !delivery.isActive)) {
    throw new Error("That email belongs to a different/inactive account. Manage it through shared account administration; this script will not change its role or identity.");
  }
  const secret = !delivery || args.includes("--reset-delivery-password") ? crypto.randomBytes(18).toString("base64url") : null;
  const hashed = secret ? await bcrypt.hash(secret, 12) : null;
  const suffix = customer._id.toString().slice(-10) + (args.includes("--new-example") ? `-${crypto.randomBytes(3).toString("hex")}` : "");
  const code = `F15-DEMO-${suffix}`;
  const pickupNumber = `F15-DEMO-PICKUP-${suffix}`, returnNumber = `F15-DEMO-RETURN-${suffix}`;
  for (const Model of [User, LoanDevice, LoanRequest, LoanAgreement]) await Model.init();
  const cases = mongoose.connection.db.collection("repaircases");
  // Prepare an absent collection without changing F1's indexes or model.
  if (!(await mongoose.connection.db.listCollections({ name: "repaircases" }).hasNext())) {
    try { await mongoose.connection.db.createCollection("repaircases"); }
    catch (error) { if (error.code !== 48) throw error; }
  }
  await mongoose.connection.transaction(async session => {
    if (!delivery) {
      await User.create([{ fullName, email, phone: "01000000001", password: hashed, role: "Delivery Staff",
        authProvider: "local", isActive: true, isEmailVerified: true, acceptedTerms: true }], { session });
    } else if (hashed) {
      await User.updateOne({ _id: delivery._id, email, role: "Delivery Staff", authProvider: "local" }, { $set: { password: hashed } }, { session });
    }
    const now = new Date();
    const common = { customerUser: customer._id, f15Demo: true,
      customer: { name: customer.fullName, email: customer.email, phone: customer.phone || "" },
      device: { category: "Smartphone", brand: "Demo", model: "F15 demonstration phone", reportedFaults: "Development demonstration only", accessories: [] },
      __v: 0, createdAt: now, updatedAt: now };
    await cases.updateOne({ caseNumber: pickupNumber, customerUser: customer._id, f15Demo: true }, { $setOnInsert: {
      ...common, caseNumber: pickupNumber, status: "Submitted", intake: { method: "Pickup" },
    } }, { upsert: true, session });
    await cases.updateOne({ caseNumber: returnNumber, customerUser: customer._id, f15Demo: true }, { $setOnInsert: {
      ...common, caseNumber: returnNumber, status: "Quotation rejected", intake: { method: "Walk-in", receivedAt: now, physicalCondition: "Sample only; no actual assessment" },
      quotations: [{ version: 1, status: "Rejected", respondedAt: now, createdAt: now, validUntil: new Date(now.getTime() + 86400000),
        total: 2500, items: [{ description: "Sample proposed work", type: "Labour", quantity: 1, unitPrice: 2500 }],
        scope: "Sample proposed work, declined for demonstration", warrantyTerms: "No completed repair", issuedBy: manager._id,
        respondedBy: customer._id, decisionSource: "Customer portal", decisionNote: "F15 demo: customer declined proposed work." }],
    } }, { upsert: true, session });
    const existing = await LoanDevice.findOne({ deviceCode: code }).session(session);
    if (existing && existing.name !== "F15 Demo loan phone") throw new Error("Demo device code conflicts with another device. No records were overwritten.");
    if (!existing) {
      const deviceId = new mongoose.Types.ObjectId(), requestId = new mongoose.Types.ObjectId(), agreementId = new mongoose.Types.ObjectId();
      await LoanDevice.create([{ _id: deviceId, deviceCode: code, name: "F15 Demo loan phone", brand: "Demo", model: "F15 phone",
        category: "Smartphone", condition: "Good", conditionNotes: "Labelled development example", accessories: ["Charger"], status: "Reserved", activeLoan: agreementId }], { session });
      await LoanRequest.create([{ _id: requestId, customer: customer._id, device: deviceId, contactName: customer.fullName,
        contactPhone: "01000000000", notes: "F15 development demonstration", status: "Approved", reviewedBy: manager._id, reviewedAt: now, loanAgreement: agreementId }], { session });
      await LoanAgreement.create([{ _id: agreementId, request: requestId, customer: customer._id, device: deviceId, lendingTerms: "F15 DEMO: return phone and charger by the agreed F4 deadline.",
        status: "Reserved", approvedBy: manager._id, approvedAt: now }], { session });
    }
  });
  console.log("F15 labelled demo records are ready (existing examples were preserved).");
  console.log(`Customer: ${customer.email}`);
  console.log(`Manager/Admin: ${manager.email}`);
  console.log(`Delivery Staff: ${email}`);
  if (secret) console.log(`Delivery Staff password (save privately; do not paste in chat): ${secret}`);
  else console.log("Delivery Staff account already exists; use its existing password. The explicit --reset-delivery-password option generates a new one if needed.");
  console.log(`Demo loan code: ${code}`);
  console.log("Available examples: repair pickup, declined-quotation return, approved/reserved loan delivery.");
  console.log("F4 staff must issue the reserved demo loan before the delivery can be completed. Later loan collection is completed only upon arrival at the centre.");
  console.log("Open http://localhost:5173/device-transport through shared login.");
}
main().catch(error => { console.error("F15 demo failed:", error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
