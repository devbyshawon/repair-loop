require('dotenv').config();

const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');

const User = require('../src/models/User');
const RepairCase = require('../src/models/RepairCase');
const Invoice = require('../src/models/Invoice');
const CaseRecord = require('../src/modules/execution/CaseRecord');
const TransportTask = require('../src/models/TransportTask');
const WarrantyClaim = require('../src/models/WarrantyClaim');

const {
  issueQuotation,
  respondQuotation,
} = require('../src/utils/intakeQuotation');

const {
  workPatch,
  qualityPatch,
  outcomePatch,
  checksFor,
} = require('../src/modules/execution/workflow');

const transportService = require('../src/services/transportService');
const warrantyService = require('../src/services/warrantyService');

const { createInvoice } = require('../src/controllers/invoiceController');
const { recordManualPayment } = require('../src/controllers/paymentController');

const DB_NAME = 'repairloop_demo';
const CASE_NUMBER = 'RL-DEMO-2026-F16';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function controllerCall(controller, req) {
  let result;
  let status = 200;

  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(data) {
      result = data;
      return this;
    },
  };

  await controller(req, res, error => {
    if (error) throw error;
  });

  assert(result, `Controller returned no response (HTTP ${status}).`);
  assert(status < 400, result.message || `Controller failed (${status}).`);
  assert(result.success !== false, result.message || 'Controller operation failed.');

  return result;
}

async function saveExecution(record, patch) {
  if (!patch) throw new Error('Execution update returned no changes.');

  const updated = await CaseRecord.findOneAndUpdate(
    { _id: record._id, __v: record.__v },
    { $set: patch, $inc: { __v: 1 } },
    { new: true, runValidators: true }
  );

  assert(updated, 'Execution case changed concurrently. Refresh and retry.');
  return updated.toObject();
}

function extractRecord(result) {
  if (!result) return null;
  if (result.task) return result.task;
  if (result.claim) return result.claim;
  if (result.data) return extractRecord(result.data);
  return result;
}

async function main() {
  assert(
    process.env.ALLOW_DEMO_SEED === 'true',
    'Set ALLOW_DEMO_SEED=true to run this demo script.'
  );

  assert(process.env.MONGO_URI, 'MONGO_URI is missing from server/.env');

  await mongoose.connect(process.env.MONGO_URI, { dbName: DB_NAME });
  assert(mongoose.connection.name === DB_NAME, 'Wrong database. Aborting.');

  console.log(`Connected to isolated database: ${mongoose.connection.name}`);

  const customer = await User.findOne({
    email: 'customer@repairloop.demo',
    role: 'Customer',
    isActive: true,
  });

  const manager = await User.findOne({
    email: 'manager@repairloop.demo',
    role: 'Manager',
    isActive: true,
  });

  const technician = await User.findOne({
    email: 'technician@repairloop.demo',
    role: 'Technician',
    isActive: true,
  });

  const delivery = await User.findOne({
    email: 'delivery@repairloop.demo',
    role: 'Delivery Staff',
    isActive: true,
  });

  assert(customer && manager && technician && delivery,
    'One or more required demo accounts are missing or inactive.');

  let existing = await RepairCase.findOne({ caseNumber: CASE_NUMBER });

  if (existing) {
    if (
      existing.status === 'Under Diagnosis' &&
      existing.__v === 0 &&
      (!existing.quotations || existing.quotations.length === 0)
    ) {
      existing = await RepairCase.findOneAndUpdate(
        {
          _id: existing._id,
          status: 'Under Diagnosis',
          __v: 0,
        },
        {
          $set: { status: 'Assessing' },
          $inc: { __v: 1 },
        },
        { returnDocument: 'after' }
      );

      assert(existing, 'Could not safely correct the initial demo case status.');
      console.log('Recovered existing F16 case and corrected status to Assessing.');
    } else {
      const resumableAssessment =
        existing.status === 'Assessing' &&
        (!existing.quotations || existing.quotations.length === 0);

      const resumableApproved =
        existing.status === 'Approved' &&
        Array.isArray(existing.quotations) &&
        existing.quotations.some(q => q.version === 1 && q.status === 'Accepted');

      assert(
        resumableAssessment || resumableApproved,
        `Existing F16 case is at an unexpected stage: ${existing.status}. Stop and inspect it.`
      );
    }
  }

  // 1. Create a separate repair case.
  const now = new Date();

  let record = existing || await RepairCase.create({
    caseNumber: CASE_NUMBER,
    customerUser: customer._id,
    assignedTechnician: technician._id,
    customer: {
      name: customer.fullName || customer.name || 'Demo Customer',
      email: customer.email,
      phone: customer.phone || '01700000000',
    },
    device: {
      category: 'Laptop',
      brand: 'Lenovo',
      model: 'ThinkPad E14',
      serialNumber: `F16-${randomUUID().slice(0, 8).toUpperCase()}`,
      accessories: ['Power adapter'],
      reportedFaults: 'Intermittent charging and unstable power connection.',
      photos: [],
    },
    intake: {
      method: 'Walk-in',
      receivedAt: now,
      physicalCondition: 'Device received in good external condition.',
    },
    diagnosis: {
      findings: 'Charging port connection is unstable; charging assembly requires replacement.',
      faultyComponents: 'Charging port assembly',
      recommendedWork: 'Replace charging port assembly and verify charging stability.',
      estimatedParts: 1800,
      estimatedLabour: 700,
      assessedAt: now,
      unrepairable: false,
    },
    status: 'Under Diagnosis',
  });

  console.log('F16: created repair case', record.caseNumber);

  // 2. Issue and accept a quotation through the F1 business rules.
  const quoteBody = {
    expectedVersion: record.__v,
    items: [
      {
        description: 'Compatible charging port assembly',
        type: 'Part',
        quantity: 1,
        unitPrice: 1800,
      },
      {
        description: 'Replacement and charging stability test',
        type: 'Labour',
        quantity: 1,
        unitPrice: 700,
      },
    ],
    scope: 'Replace the charging port assembly and verify stable charging.',
    warrantyTerms: '90-day warranty on the replaced charging port assembly.',
    warrantyDurationDays: 90,
    validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
  };

  record = await RepairCase.findById(record._id);

  let acceptedQuotation = (record.quotations || [])
    .filter(q => q.status === 'Accepted')
    .sort((a, b) => b.version - a.version)[0];

  if (!acceptedQuotation) {
    issueQuotation(record, quoteBody, manager);
    await record.save();

    record = await RepairCase.findById(record._id);

    respondQuotation(
      record,
      1,
      {
        expectedVersion: record.__v,
        decision: 'Accepted',
        customerConfirmed: true,
        reason: 'Demo customer approved the repair quotation.',
      },
      customer
    );

    await record.save();
    record = await RepairCase.findById(record._id);

    acceptedQuotation = (record.quotations || [])
      .filter(q => q.status === 'Accepted')
      .sort((a, b) => b.version - a.version)[0];
  }

  assert(acceptedQuotation, 'No accepted quotation is available for F16.');
  console.log('F1: accepted quotation verified.');


  // 3. Create and fully pay a separate invoice through controllers.
  let invoice = await Invoice.findOne({
    repairCase: record._id,
    quotationVersion: acceptedQuotation.version,
  });

  if (!invoice) {
    const invoiceResult = await controllerCall(createInvoice, {
      user: manager,
      body: {
        repairCaseId: String(record._id),
        quotationVersion: acceptedQuotation.version,
      },
    });

    invoice = invoiceResult.invoice;
  }

  assert(invoice && invoice._id, 'F16 invoice could not be loaded.');

  const outstandingPaisa = Number(invoice.outstandingAmountPaisa);

  assert(
    Number.isSafeInteger(outstandingPaisa) && outstandingPaisa >= 0,
    'Invoice outstandingAmountPaisa is invalid.'
  );

  if (outstandingPaisa > 0) {
    await controllerCall(recordManualPayment, {
      user: manager,
      body: {
        invoiceId: String(invoice._id),
        amount: outstandingPaisa / 100,
        paymentMethod: 'Cash',
        paymentType: 'Full',
      },
    });
  }

  invoice = await Invoice.findById(invoice._id);
  assert(
    invoice && invoice.outstandingAmountPaisa === 0 && invoice.status === 'Paid',
    'F16 invoice is not fully paid.'
  );

  console.log('F7: separate F16 invoice fully paid.');


  // 4. Complete repair work through F5 workflow rules.
  let execution = await CaseRecord.findById(record._id).lean();
  assert(execution, 'Execution case could not be loaded.');

  if (execution.status === 'Approved' || execution.status === 'In repair') {
    const oldTasks = execution.execution?.tasks || [];

    const tasks = oldTasks.length
      ? oldTasks.map((task, index) => ({
          ...(task.id ? { id: task.id } : {}),
          title: task.title || `Repair task ${index + 1}`,
          status: 'Done',
          notes: task.notes || 'Repair work completed and verified.',
        }))
      : [
          {
            title: 'Replace charging port assembly',
            status: 'Done',
            notes: 'Replacement completed.',
          },
          {
            title: 'Verify charging stability',
            status: 'Done',
            notes: 'Charging tested successfully.',
          },
        ];

    const work = workPatch(
      execution,
      {
        expectedVersion: execution.__v,
        execution: {
          tasks,
          progress: 100,
          workNotes: 'Replaced charging port assembly and completed functional testing.',
          delayReason: '',
        },
      },
      manager,
      technician
    );

    if (work) {
      execution = await saveExecution(execution, work);
    } else {
      execution = await CaseRecord.findById(record._id).lean();
    }
  }

  assert(
    ['In repair', 'Quality check', 'Ready for return'].includes(execution.status),
    `Unexpected execution status before quality inspection: ${execution.status}`
  );

  // 4A. Pass the current checklist.
  if (execution.status === 'In repair' || execution.status === 'Quality check') {
    const checks = checksFor(execution).map(check => ({
      name: check.name,
      result: 'Pass',
      notes: check.notes || (
        check.name === 'Power-on and charging'
          ? 'Device powers on and charges consistently.'
          : check.name === 'Core functionality'
            ? 'Core device functions verified.'
            : check.name === 'Final visual inspection'
              ? 'No visible damage from repair work.'
              : 'Additional repair quality check passed.'
      ),
    }));

    const quality = qualityPatch(
      execution,
      { expectedVersion: execution.__v, checks },
      manager,
      technician
    );

    if (quality) {
      execution = await saveExecution(execution, quality);
    } else {
      execution = await CaseRecord.findById(record._id).lean();
    }
  }

  // 4B. Mark the repair ready for return.
  if (execution.status !== 'Ready for return') {
    assert(
      execution.status === 'Quality check',
      `Cannot close repair from status ${execution.status}.`
    );

    const outcome = outcomePatch(
      execution,
      {
        expectedVersion: execution.__v,
        outcome: 'Repaired',
        reason: '',
      },
      manager,
      technician
    );

    execution = await saveExecution(execution, outcome);
  }

  execution = await CaseRecord.findById(record._id).lean();

  assert(
    execution.status === 'Ready for return' &&
    execution.execution?.outcome === 'Repaired',
    'F5 repair did not reach Ready for return with Repaired outcome.'
  );

  console.log('F5: repair completed; quality inspection passed.');

  // 5. Reuse or create the RepairReturn task.
  let task = await TransportTask.findOne({
    type: 'RepairReturn',
    sourceId: record._id,
    active: true,
  });

  if (!task) {
    const taskResult = await transportService.createTask(customer._id, {
      type: 'RepairReturn',
      sourceId: String(record._id),
      contact: {
        name: customer.fullName || customer.name || 'Demo Customer',
        phone: customer.phone || '01700000000',
      },
      location: {
        latitude: 23.8103,
        longitude: 90.4125,
        address: 'Demo delivery location, Dhaka, Bangladesh',
        confirmed: true,
      },
    });

    const createdTask = extractRecord(taskResult);
    assert(createdTask?._id, 'RepairReturn task creation returned no task.');

    task = await TransportTask.findById(createdTask._id);
  }

  assert(task, 'Could not load the F16 RepairReturn task.');

  if (task.status === 'Pending') {
    if (!task.assignedTo) {
      await transportService.assignTask(
        manager._id,
        task._id,
        {
          expectedVersion: task.__v,
          deliveryStaffId: String(delivery._id),
        }
      );

      task = await TransportTask.findById(task._id);
    }

    assert(
      task && String(task.assignedTo) === String(delivery._id),
      'RepairReturn task is assigned to another Delivery Staff account. No reassignment was attempted.'
    );

    await transportService.completeTask(
      delivery._id,
      task._id,
      {
        expectedVersion: task.__v,
        notes: 'Repaired device delivered to customer; delivery confirmed.',
      }
    );

    task = await TransportTask.findById(task._id);
  }

  assert(
    task && task.status === 'Completed',
    `RepairReturn task is not completed. Current status: ${task?.status || 'missing'}`
  );

  console.log('F15: RepairReturn task completed and verified.');

  // 6. Reuse or submit the F16 warranty claim.
  let claim = await WarrantyClaim.findOne({
    originalCase: record._id,
    active: true,
  });

  if (!claim) {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5Z8AAAAASUVORK5CYII=',
      'base64'
    );

    const evidence = {
      fieldname: 'evidence',
      originalname: 'warranty-evidence.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: png.length,
      buffer: png,
    };

    const claimResult = await warrantyService.createClaim(
      customer._id,
      {
        originalCase: String(record._id),
        fault: 'Charging connection has become intermittent again during the warranty period.',
        followupMethod: 'Walk-in',
      },
      [evidence]
    );

    const createdClaim = extractRecord(claimResult);
    assert(createdClaim?._id, 'Warranty claim was not returned by the service.');

    claim = await WarrantyClaim.findById(createdClaim._id);
  }

  assert(claim, 'Could not load the F16 warranty claim.');
  console.log('F16: warranty claim submitted or existing claim recovered.');

  // 7. Review only claims that are still awaiting review.
  if (claim.status === 'Submitted') {
    const reviewResult = await warrantyService.reviewClaim(
      manager._id,
      String(claim._id),
      {
        expectedVersion: claim.__v,
        decision: 'Covered',
        reason: 'The reported charging fault is covered by the original repair warranty.',
        scopeAssessment: 'The reported issue matches the original charging port replacement scope.',
        agreedDurationDays: 90,
        withinOriginalScope: true,
        coveredItemIndices: [0],
        coveredScope: 'Inspect and, if necessary, correct the replaced charging port assembly at no additional charge.',
      }
    );

    console.log('F16 manager review result:', JSON.stringify(reviewResult, null, 2));
  } else {
    console.log(`F16: existing claim status is ${claim.status}; review was not repeated.`);
  }

  claim = await WarrantyClaim.findById(claim._id).lean();

  console.log('\n========== F16 DEMO RESULT ==========');
  console.log('Case:', CASE_NUMBER);
  console.log('Repair status:', execution.status);
  console.log('Repair outcome:', execution.execution?.outcome);
  console.log('Transport task:', task.status);
  console.log('Warranty claim:', claim?.claimNumber || String(claim?._id));
  console.log('Warranty status:', claim?.status);
  console.log('Follow-up case:', claim?.followUpCase || 'Not created');

  assert(
    claim && ['FollowUp', 'Resolved', 'Closed'].includes(claim.status),
    `Warranty claim has not reached a reviewed state. Current status: ${claim?.status || 'missing'}`
  );

  console.log('\nF16 warranty submission and manager review demonstrated.');
  if (claim.status === 'FollowUp') {
    console.log('The follow-up repair remains to be completed before the claim can be resolved.');
  }

  await mongoose.disconnect();
}

main().catch(async error => {
  console.error('\nF16 DEMO FAILED:');
  console.error(error.stack || error.message);

  try {
    await mongoose.disconnect();
  } catch (_) {}

  process.exitCode = 1;
});
