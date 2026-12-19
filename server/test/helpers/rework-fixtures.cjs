const w = require('../../src/modules/rework/workflow');
const ids = { case: '111111111111111111111111', admin: 'aaaaaaaaaaaaaaaaaaaaaaaa', tech: 'bbbbbbbbbbbbbbbbbbbbbbbb', otherTech: 'cccccccccccccccccccccccc', customer: 'dddddddddddddddddddddddd', otherCustomer: 'eeeeeeeeeeeeeeeeeeeeeeee', part: 'ffffffffffffffffffffffff' };
const admin = { _id: ids.admin, role: 'Admin', fullName: 'Test Admin', isActive: true };
const tech = { _id: ids.tech, role: 'Technician', fullName: 'Test Technician', isActive: true };
const part = { _id: ids.part, name: 'Compatible screen', partCode: 'TEST-SCREEN', compatibleModels: ['Example M1'], availableQuantity: 3, unitCost: 300 };
function base() { return { _id: ids.case, __v: 2, caseNumber: 'RL-TEST', customerUser: ids.customer, assignedTechnician: ids.tech,
  customer: { name: 'Customer A' }, device: { category: 'Phone', brand: 'Example', model: 'M1' },
  intake: { receivedAt: '2026-01-01T00:00:00Z' }, diagnosis: { findings: 'Display fault', unrepairable: false },
  quotations: [{ version: 1, status: 'Accepted', scope: 'Replace screen and test', items: [{ type: 'Part', description: 'Screen', quantity: 2, unitPrice: 500 }] }],
  status: 'Quality check', execution: { outcome: 'Pending', progress: 100, workRevision: 1, checksWorkRevision: 1, checksQuotationVersion: 1,
    tasks: [{ id: 'original', title: 'Original repair', status: 'Done', notes: 'Original work' }],
    checks: w.sourceFailure ? [{ name: 'Power-on and charging', result: 'Pass', notes: 'Charges' }, { name: 'Core functionality', result: 'Fail', notes: 'Touch unresponsive' }, { name: 'Final visual inspection', result: 'Pass', notes: 'No gaps' }] : [],
    checksRecordedAt: '2026-01-02T00:00:00Z', checksRecordedBy: ids.tech, workLog: [], partsUsed: [], checkHistory: [] } }; }
function apply(record, patch) { return { ...record, ...structuredClone(patch), __v: (record.__v || 0) + 1 }; }
function opened() { const record = base(); return apply(record, w.openPatch(record, { expectedVersion: record.__v, technicianId: ids.tech, reason: 'Correct failed touch test' }, admin, tech)); }
const task = () => ({ title: 'Reconnect display cable', status: 'Done', action: 'Reseated connector and secured cable', blockedReason: '' });
function planBody(record, extra = {}) { return { expectedVersion: record.__v, technicianId: ids.tech, tasks: [task()], requiredParts: [], notes: 'Corrective work performed', ...extra }; }
function planned() { const record = opened(); return apply(record, w.planPatch(record, planBody(record), tech, tech, [])); }
function submitted() { const record = planned(); return apply(record, w.submitPatch(record, { expectedVersion: record.__v }, tech, tech)); }
function inspectBody(record, result = 'Pass') { return { expectedVersion: record.__v, attemptId: record.rework.attempts.at(-1).id,
  checks: record.rework.attempts.at(-1).checks.map((check, i) => ({ name: check.name, result: i === 1 ? result : 'Pass', notes: i === 1 && result === 'Fail' ? 'Still unresponsive' : 'Verified physically; works correctly' })) }; }
module.exports = { w, ids, admin, tech, part, base, apply, opened, task, planBody, planned, submitted, inspectBody };
