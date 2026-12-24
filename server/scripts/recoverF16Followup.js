require('dotenv').config();

const mongoose = require('mongoose');

const User = require('../src/models/User');
const RepairCase = require('../src/models/RepairCase');
const CaseRecord = require('../src/modules/execution/CaseRecord');
const WarrantyClaim = require('../src/models/WarrantyClaim');

const { assessmentPatch } = require('../src/utils/intakeValidation');
const { issueQuotation, respondQuotation } = require('../src/utils/intakeQuotation');

const {
  assignmentPatch,
  workPatch,
  qualityPatch,
  outcomePatch,
  checksFor,
} = require('../src/modules/execution/workflow');

const warrantyService = require('../src/services/warrantyService');

const DB_NAME = 'repairloop_demo';
const FOLLOWUP_CASE = 'RL-2026-D61BADC8';
const CLAIM_NUMBER = 'WC-2026-2AF54B10';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function saveExecution(record, patch) {
  const updated = await CaseRecord.findOneAndUpdate(
    { _id: record._id, __v: record.__v },
    { $set: patch, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true }
  );

  assert(updated, 'Execution record changed concurrently. Recovery stopped.');
  return updated.toObject();
}

async function main() {
  assert(process.env.ALLOW_DEMO_SEED === 'true',
    'Set ALLOW_DEMO_SEED=true before running.');
  assert(process.env.MONGO_URI, 'MONGO_URI is missing.');

  await mongoose.connect(process.env.MONGO_URI, { dbName: DB_NAME });
  assert(mongoose.connection.name === DB_NAME, 'Wrong database. Aborting.');

  console.log('Connected to:', mongoose.connection.name);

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

  assert(customer && manager && technician,
    'Required active demo accounts are missing.');

  let record = await RepairCase.findOne({ caseNumber: FOLLOWUP_CASE });
  let claim = await WarrantyClaim.findOne({ claimNumber: CLAIM_NUMBER });

  assert(record && claim, 'Existing follow-up case or warranty claim not found.');
  assert(String(claim.followUpCase) === String(record._id),
    'Warranty claim does not reference this follow-up case.');
  assert(claim.status === 'FollowUp' || claim.status === 'Resolved',
    `Unexpected warranty claim status: ${claim.status}`);

  console.log('Existing case:', record.caseNumber, record.status);
  console.log('Existing claim:', claim.claimNumber, claim.status);

  // 1. Complete physical receipt and diagnosis if not already recorded.
  record = await RepairCase.findById(record._id);

  if (!record.intake?.receivedAt ||
      !record.intake?.physicalCondition ||
      !record.diagnosis?.findings) {
    const patch = assessmentPatch(record, {
      expectedVersion: record.__v,
      intake: {
        receivedAt: record.intake?.receivedAt
          ? new Date(record.intake.receivedAt).toISOString()
          : new Date().toISOString(),
        physicalCondition: record.intake?.physicalCondition ||
          'Device received for warranty follow-up inspection in good external condition.',
      },
      diagnosis: {
        findings: record.diagnosis?.findings ||
          'The charging connection requires inspection under the approved original warranty scope.',
        faultyComponents: record.diagnosis?.faultyComponents ||
          'Previously replaced charging port assembly',
        recommendedWork: record.diagnosis?.recommendedWork ||
          record.warrantyFollowup?.coveredScope,
        unrepairable: false,
      },
    });

    Object.assign(record, patch);
    await record.save();
    console.log('F1: follow-up receipt and diagnosis saved.');
  } else {
    console.log('F1: receipt and diagnosis already present.');
  }

  // 2. Issue a warranty quotation if one does not exist.
  record = await RepairCase.findById(record._id);

  let accepted = (record.quotations || [])
    .filter(q => q.status === 'Accepted')
    .sort((a, b) => b.version - a.version)[0];

  if (!accepted) {
    let pending = (record.quotations || [])
      .filter(q => q.status === 'Pending')
      .sort((a, b) => b.version - a.version)[0];

    if (!pending) {
      assert(record.warrantyFollowup?.coveredScope,
        'Approved warranty coverage scope is missing.');

      issueQuotation(record, {
        expectedVersion: record.__v,
        items: [
          {
            description: 'Compatible charging port assembly',
            type: 'Part',
            quantity: 1,
            unitPrice: 0,
          },
          {
            description: 'Inspection and charging stability correction',
            type: 'Labour',
            quantity: 1,
            unitPrice: 0,
          },
        ],
        scope: record.warrantyFollowup.coveredScope,
        warrantyTerms: 'Work performed under the approved original warranty claim.',
        warrantyDurationDays: 0,
        validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
      }, manager);

      await record.save();
      record = await RepairCase.findById(record._id);

      pending = (record.quotations || [])
        .filter(q => q.status === 'Pending')
        .sort((a, b) => b.version - a.version)[0];
    }

    assert(pending, 'Could not create or find the pending follow-up quotation.');

    respondQuotation(record, pending.version, {
      expectedVersion: record.__v,
      decision: 'Accepted',
      customerConfirmed: true,
      reason: 'Demo customer accepts the approved no-additional-charge warranty follow-up.',
    }, customer);

    await record.save();
    record = await RepairCase.findById(record._id);

    accepted = (record.quotations || [])
      .filter(q => q.status === 'Accepted')
      .sort((a, b) => b.version - a.version)[0];
  }

  assert(accepted, 'Follow-up quotation has not been accepted.');
  console.log('F1: warranty quotation accepted.');

  // 3. Assign the existing demo Technician through execution rules.
  let execution = await CaseRecord.findById(record._id).lean();
  assert(execution, 'Execution record not found.');

  if (execution.status === 'Approved' &&
      String(execution.assignedTechnician || '') !== String(technician._id)) {
    const patch = assignmentPatch(
      execution,
      {
        expectedVersion: execution.__v,
        technicianId: String(technician._id),
      },
      manager,
      technician
    );

    execution = await saveExecution(execution, patch);
    console.log('F5: Technician assigned.');
  }

  // 4. Complete the repair work.
  execution = await CaseRecord.findById(record._id).lean();

  if (['Approved', 'In repair'].includes(execution.status)) {
    const oldTasks = execution.execution?.tasks || [];

    const tasks = oldTasks.length
      ? oldTasks.map((task, index) => ({
          ...(task.id ? { id: task.id } : {}),
          title: task.title || `Warranty repair task ${index + 1}`,
          status: 'Done',
          notes: 'Warranty inspection and corrective work completed.',
        }))
      : [{
          title: 'Inspect and correct charging port assembly',
          status: 'Done',
          notes: 'Charging port assembly inspected and charging stability verified.',
        }];

    const patch = workPatch(execution, {
      expectedVersion: execution.__v,
      execution: {
        tasks,
        progress: 100,
        workNotes: 'Completed the approved warranty follow-up at no additional charge.',
        delayReason: '',
      },
    }, manager, technician);

    execution = await saveExecution(execution, patch);
    console.log('F5: warranty repair work completed.');
  }

  // 5. Pass the required quality checks.
  execution = await CaseRecord.findById(record._id).lean();

  if (['In repair', 'Quality check'].includes(execution.status)) {
    const checks = checksFor(execution).map(check => ({
      name: check.name,
      result: 'Pass',
      notes: 'Warranty follow-up inspection passed: ' + check.name,
    }));

    const patch = qualityPatch(execution, {
      expectedVersion: execution.__v,
      checks,
    }, manager, technician);

    execution = await saveExecution(execution, patch);
    console.log('F5: quality inspection passed.');
  }

  // 6. Record the completed repair outcome.
  execution = await CaseRecord.findById(record._id).lean();

  if (execution.status !== 'Ready for return') {
    assert(execution.status === 'Quality check',
      `Cannot complete repair from execution status ${execution.status}.`);

    const patch = outcomePatch(execution, {
      expectedVersion: execution.__v,
      outcome: 'Repaired',
      reason: 'Warranty follow-up correction completed successfully.',
    }, manager, technician);

    execution = await saveExecution(execution, patch);
  }

  execution = await CaseRecord.findById(record._id).lean();

  assert(execution.status === 'Ready for return' &&
    execution.execution?.outcome === 'Repaired',
    'Follow-up repair did not reach the completed state.');

  console.log('F5: follow-up case is Ready for return.');

  // 7. Resolve the warranty claim through the warranty service.
  claim = await WarrantyClaim.findById(claim._id);

  if (claim.status === 'FollowUp') {
    record = await RepairCase.findById(record._id);

    const result = await warrantyService.closeClaim(
      manager._id,
      String(claim._id),
      {
        expectedVersion: claim.__v,
        expectedFollowUpVersion: record.__v,
        explanation: 'The approved warranty follow-up repair was completed and passed quality inspection.',
        notProceedingConfirmed: false,
      }
    );

    console.log('Warranty closure result:', JSON.stringify(result, null, 2));
  }

  claim = await WarrantyClaim.findById(claim._id).lean();
  record = await RepairCase.findById(record._id).lean();

  console.log('\n========== F16 RECOVERY RESULT ==========');
  console.log('Follow-up case:', record.caseNumber);
  console.log('Case status:', record.status);
  console.log('Execution status:', execution.status);
  console.log('Execution outcome:', execution.execution?.outcome);
  console.log('Warranty claim:', claim.claimNumber);
  console.log('Warranty status:', claim.status);

  assert(claim.status === 'Resolved',
    `Warranty claim is not Resolved. Current status: ${claim.status}`);

  console.log('\nF16 FOLLOW-UP COMPLETED AND WARRANTY CLAIM RESOLVED.');
}

main()
  .catch(error => {
    console.error('\nF16 FOLLOW-UP RECOVERY FAILED:');
    console.error(error.stack || error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  });
