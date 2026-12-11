// Explicit development fixture only. F1 owns real intake/assessment/quotation workflows.
const mongoose = require("mongoose");
const User = require("../src/models/User");
const { developmentUri } = require("./f8DevDatabase");

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg.startsWith("--") && arg !== "--remove")) throw new Error("Only --remove is supported.");
  const email = (args.find(arg => !arg.startsWith("--")) || "loan.customer@example.test").trim().toLowerCase();
  await mongoose.connect(developmentUri());
  const customer = await User.findOne({ email, role: "Customer", isActive: true, isEmailVerified: true });
  if (!customer) throw new Error("Choose an existing active, verified Customer account. No account changes were made.");
  const collection = mongoose.connection.db.collection("repaircases");
  const caseNumber = `F8-DEMO-${customer._id}`;
  const filter = { caseNumber, customerUser: customer._id, f8Demo: true };
  if (args.includes("--remove")) {
    const result = await collection.deleteOne(filter);
    console.log(`Removed ${result.deletedCount} F8 demo repair case. Saved comparison snapshots are retained.`);
    return;
  }
  const actor = await User.findOne({ role: { $in: ["Manager", "Admin"] }, isActive: true });
  if (!actor) throw new Error("An active Manager or Admin account is needed for the demonstration quotation.");
  const now = new Date();
  const result = await collection.updateOne(filter, { $setOnInsert: {
    ...filter, customer: { name: customer.fullName, email: customer.email, phone: customer.phone || "" },
    device: { category: "Smartphone", brand: "Samsung", model: "Galaxy A14 (F8 demo)", accessories: [], reportedFaults: "Demonstration screen damage" },
    intake: { method: "Walk-in", receivedAt: now, physicalCondition: "Development demonstration only" },
    diagnosis: { findings: "F8 demonstration quotation; no real assessment performed.", assessedAt: now, unrepairable: false },
    status: "Awaiting approval", __v: 0, createdAt: now, updatedAt: now,
    quotations: [{ version: 1, items: [{ description: "Demo replacement screen", type: "Part", quantity: 1, unitPrice: 2000 },
      { description: "Demo labour", type: "Labour", quantity: 1, unitPrice: 500 }], total: 2500,
      scope: "F8 demonstration: screen replacement. This is sample data for comparison testing.", warrantyTerms: "Demonstration only",
      validUntil: new Date(now.getTime() + 7 * 86400000), createdAt: now, status: "Pending", issuedBy: actor._id,
      basedOnCaseVersion: 0, basedOnAssessmentAt: now }],
  } }, { upsert: true });
  console.log(result.upsertedCount ? "Created one clearly labelled F8 demo case with a pending BDT 2,500 quotation, valid for seven days." :
    "The F8 demo case already exists; no changes made. Use --remove and rerun this script to replace an expired demo.");
  console.log(`Customer: ${customer.email}`);
  console.log("Open http://localhost:5173/cost-comparison after signing in with this Customer account.");
}
main().catch(error => { console.error("F8 demo failed:", error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
