const express = require('express');
const mongoose = require('mongoose');
const authenticate = require('../../middleware/authMiddleware');
const roles = require('../../middleware/authorizeRoles');
const report = require('./report');
const CASE_FIELDS = { caseNumber: 1, device: 1, assignedTechnician: 1, intake: 1, status: 1, execution: 1, rework: 1, quotations: 1 };
function createReportsRouter({ db = () => mongoose.connection.db, clock = () => Date.now() } = {}) {
  const router = express.Router();
  router.use(authenticate, roles('Manager', 'Admin'));
  const route = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(error => {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    next(error);
  });
  async function load(query) {
    const now = clock(), f = report.filters(query, now), database = db();
    if (!database) throw Object.assign(new Error('Database is unavailable.'), { statusCode: 503 });
    const filter = { 'intake.receivedAt': { $gte: new Date(f.start), $lt: new Date(Math.min(f.end, now + 1)) } };
    const records = await database.collection('repaircases').find(filter, { projection: CASE_FIELDS }).limit(5001).toArray();
    if (records.length > 5000) throw Object.assign(new Error('Report exceeds 5,000 cases. Narrow the date range.'), { statusCode: 422 });
    const selected = records.filter(r => report.matches(r, f, now));
    const ids = selected.map(r => r._id), staffIds = selected.map(r => r.assignedTechnician).filter(Boolean);
    const invoices = ids.length ? await database.collection('invoices').find({ repairCase: { $in: ids } }, { projection: { repairCase: 1, invoiceNumber: 1, currency: 1 } }).limit(10001).toArray() : [];
    if (invoices.length > 10000) throw Object.assign(new Error('Too many invoices. Narrow the date range.'), { statusCode: 422 });
    const [payments, users] = await Promise.all([
      invoices.length ? database.collection('payments').find({ invoice: { $in: invoices.map(i => i._id) }, status: 'Success' }, { projection: { invoice: 1, amountPaisa: 1, currency: 1, status: 1, transactionId: 1, gatewayTransactionId: 1, paymentMethod: 1, verifiedAt: 1, paidAt: 1 } }).limit(20001).toArray() : [],
      staffIds.length ? database.collection('users').find({ _id: { $in: staffIds } }, { projection: { fullName: 1 } }).toArray() : []
    ]);
    if (payments.length > 20000) throw Object.assign(new Error('Too many payments. Narrow the date range.'), { statusCode: 422 });
    return report.build(selected, invoices, payments, users, f, now);
  }
  router.get('/technicians', route(async (req, res) => {
    const database = db();
    if (!database) return res.status(503).json({ message: 'Database is unavailable.' });
    const rows = await database.collection('users').find({ role: 'Technician' }, { projection: { fullName: 1, isActive: 1 } }).sort({ fullName: 1, _id: 1 }).limit(1001).toArray();
    if (rows.length > 1000) return res.status(422).json({ message: 'Technician list exceeds supported size.' });
    res.json({ technicians: rows.map(u => ({ id: String(u._id), name: u.fullName, active: u.isActive !== false })) });
  }));
  router.get('/operations', route(async (req, res) => {
    const data = await load(req.query), start = (data.filters.page - 1) * 25;
    res.json({ ...data, rows: data.rows.slice(start, start + 25), total: data.rows.length, pageSize: 25 });
  }));
  router.get('/cases/:id', route(async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ message: 'Invalid case ID.' });
    const data = await load(req.query), row = data.rows.find(r => r.id === req.params.id.toLowerCase());
    if (!row) return res.status(404).json({ message: 'Case not found within these filters.' });
    res.json({ ...row, generatedAt: data.generatedAt });
  }));
  return router;
}
module.exports = createReportsRouter;
