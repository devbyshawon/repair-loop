// Optional local demonstration fixture. Never imported or run by the application.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Cases = require('../modules/execution/CaseRecord');
const Part = require('../models/Part');
const StockMovement = require('../models/StockMovement');
const { applyStockMovement } = require('../services/stockService');
async function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--case');
  const caseId = index >= 0 ? args[index + 1] : '';
  if (!args.includes('--confirm-demo') || !mongoose.isObjectIdOrHexString(caseId)) throw new Error('Usage from server folder: node src/scripts/seedExecutionDemoParts.js --case <case-id> --confirm-demo');
  if (!process.env.MONGO_URI || !process.env.ADMIN_EMAIL) throw new Error('Set the existing private MONGO_URI and ADMIN_EMAIL first. Do not share their values.');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const admin = await User.findOne({ email: process.env.ADMIN_EMAIL.trim().toLowerCase(), role: { $in: ['Admin', 'Manager'] }, isActive: true });
    if (!admin) throw new Error('ADMIN_EMAIL must identify an existing active Admin or Manager. No accounts were created.');
    const repair = await Cases.findById(caseId).select('device quotations').lean();
    if (!repair?.device?.model?.trim()) throw new Error('Choose an existing repair case with a recorded device model.');
    await Promise.all([Part.init(), StockMovement.init()]);
    const line = repair.quotations?.at(-1)?.items?.find(item => item.type === 'Part');
    const suffix = caseId.slice(-8).toUpperCase();
    const specifications = [
      { partCode: `F5-DEMO-${suffix}-MATCH`, name: `Demo ${(line?.description || 'replacement part').slice(0, 110)}`, compatibleModels: [`${repair.device.brand || ''} ${repair.device.model}`.trim()], quantity: 3 },
      { partCode: `F5-DEMO-${suffix}-OTHER`, name: 'Demo incompatible part', compatibleModels: ['F5 Demo Incompatible Model'], quantity: 2 },
    ];
    const session = await mongoose.startSession();
    const created = [];
    try {
      await session.withTransaction(async () => {
        created.length = 0;
        for (const item of specifications) {
          const existing = await Part.findOne({ partCode: item.partCode }).session(session);
          if (existing) { created.push({ partCode: existing.partCode, result: 'Already exists; stock was not reset' }); continue; }
          const [part] = await Part.create([{ partCode: item.partCode, name: item.name,
            description: 'Feature 5 demonstration fixture; do not use for real repairs.', compatibleModels: item.compatibleModels,
            unitCost: 300, reorderLevel: 1, availableQuantity: 0 }], { session });
          await applyStockMovement({ partId: part._id, type: 'OPENING', quantity: item.quantity,
            reason: 'Explicit Feature 5 demonstration fixture', recordedBy: admin._id,
            reference: caseId, operationKey: `f5-demo:${item.partCode}:opening` }, session);
          created.push({ partCode: item.partCode, result: 'Created with opening stock' });
        }
      });
      console.table(created);
      console.log('Only the two case-specific F5-DEMO part codes were considered. Repair approval and case data were not changed.');
    } finally { await session.endSession(); }
  } finally { await mongoose.disconnect(); }
}
if (require.main === module) main().catch(error => {
  const known = error.message?.startsWith('Usage') || /ADMIN_EMAIL|Choose an existing|Set the existing/.test(error.message || '');
  console.error(known ? error.message : 'Demo setup failed. Check the database connection, transaction support and duplicate demo codes. Existing stock was not reset.');
  process.exitCode = 1;
});
module.exports = { main };
