const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startComplaintHarness } = require("./helpers/complaintHarness");

async function createInvoiceChargeComplaint(h, options = {}) {
  const customerRole = options.customerRole || "Customer";
  const repairCase = await h.createCase(customerRole);
  const invoice = await h.createInvoice(customerRole, repairCase);

  const response = await h.request(customerRole, "", {
    method: "POST",
    json: {
      repairCase: String(repairCase._id),
      invoice: String(invoice._id),
      category: "Invoice Charge",
      subject: "Disputed invoice charge",
      description: "I would like this invoice charge reviewed.",
    },
  });

  assert.equal(response.status, 201, await response.clone().text());
  const complaint = (await response.json()).complaint;

  return { repairCase, invoice, complaint };
}

async function resolveComplaint(h, complaintId) {
  const response = await h.request("Manager", `/${complaintId}/review`, {
    method: "PATCH",
    json: {
      status: "Under Review",
      findings: "The disputed invoice charge has been investigated.",
    },
  });

  assert.equal(response.status, 200, await response.clone().text());

  const resolution = await h.request("Manager", `/${complaintId}/resolution`, {
    method: "PATCH",
    json: {
      decision: "Resolved",
      response: "The invoice dispute has been resolved.",
      findings: "The original invoice charge requires correction.",
      correctiveAction: "Apply the approved billing adjustment.",
    },
  });

  assert.equal(resolution.status, 200, await resolution.clone().text());
}

async function applyCorrection(h, complaintId, role, data) {
  return h.request(role, `/${complaintId}/billing-correction`, {
    method: "POST",
    json: data,
  });
}

test("F14 billing correction applies a discount to the linked invoice", async (t) => {
  const h = await startComplaintHarness(t);
  const { invoice, complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  const response = await applyCorrection(h, complaint._id, "Manager", {
    adjustmentType: "Discount",
    amount: "25.00",
    reason: "Approved correction after invoice investigation.",
  });

  assert.equal(response.status, 200, await response.clone().text());

  const body = await response.json();

  assert.equal(body.complaint.billingCorrection.approved, true);
  assert.equal(body.invoice.totalAmountPaisa, 7500);
  assert.equal(body.invoice.outstandingAmountPaisa, 7500);
  assert.equal(body.invoice.paidAmountPaisa, 0);
  assert.equal(body.invoice.adjustments.length, 1);
  assert.equal(body.invoice.adjustments[0].adjustmentType, "Discount");
  assert.equal(body.invoice.adjustments[0].amountPaisa, 2500);
  assert.equal(
    String(body.invoice.adjustments[0].complaint),
    String(complaint._id)
  );

  const savedInvoice = await h.models.Invoice.findById(invoice._id);
  const savedComplaint = await h.models.ServiceComplaint.findById(complaint._id);

  assert.equal(savedInvoice.totalAmountPaisa, 7500);
  assert.equal(savedComplaint.billingCorrection.approved, true);
});

test("F14 billing correction applies an additional charge", async (t) => {
  const h = await startComplaintHarness(t);
  const { complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  const response = await applyCorrection(h, complaint._id, "Admin", {
    adjustmentType: "Additional Charge",
    amount: "15.50",
    reason: "Approved additional charge after investigation.",
  });

  assert.equal(response.status, 200, await response.clone().text());

  const body = await response.json();

  assert.equal(body.invoice.totalAmountPaisa, 11550);
  assert.equal(body.invoice.outstandingAmountPaisa, 11550);
  assert.equal(body.invoice.adjustments.length, 1);
  assert.equal(body.invoice.adjustments[0].amountPaisa, 1550);
});

test("F14 billing correction is restricted to Manager and Admin", async (t) => {
  const h = await startComplaintHarness(t);
  const { complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  for (const role of [
    "Customer",
    "Technician",
    "Inventory Officer",
    "Delivery Staff",
  ]) {
    const response = await applyCorrection(h, complaint._id, role, {
      adjustmentType: "Discount",
      amount: "10.00",
      reason: "Unauthorized adjustment attempt.",
    });

    assert.equal(response.status, 403, `${role} should be forbidden`);
  }
});

test("F14 billing correction cannot be applied twice", async (t) => {
  const h = await startComplaintHarness(t);
  const { complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  const data = {
    adjustmentType: "Discount",
    amount: "10.00",
    reason: "Approved invoice correction.",
  };

  const first = await applyCorrection(h, complaint._id, "Manager", data);
  assert.equal(first.status, 200, await first.clone().text());

  const second = await applyCorrection(h, complaint._id, "Manager", data);
  assert.equal(second.status, 409, await second.clone().text());
});

test("F14 billing correction requires a resolved complaint", async (t) => {
  const h = await startComplaintHarness(t);
  const { complaint } = await createInvoiceChargeComplaint(h);

  const response = await applyCorrection(h, complaint._id, "Manager", {
    adjustmentType: "Discount",
    amount: "10.00",
    reason: "Attempt before resolution.",
  });

  assert.equal(response.status, 400, await response.clone().text());
});

test("F14 billing correction rejects invalid amounts", async (t) => {
  const h = await startComplaintHarness(t);
  const { complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  for (const amount of ["0", "-10", "abc", "10.999", ""]) {
    const response = await applyCorrection(h, complaint._id, "Manager", {
      adjustmentType: "Discount",
      amount,
      reason: "Testing invalid amount validation.",
    });

    assert.equal(response.status, 400, `Amount ${JSON.stringify(amount)}`);
  }
});

test("F14 billing correction cannot exceed the outstanding balance", async (t) => {
  const h = await startComplaintHarness(t);
  const { invoice, complaint } = await createInvoiceChargeComplaint(h);

  await h.models.Invoice.findByIdAndUpdate(invoice._id, {
    $set: {
      paidAmountPaisa: 5000,
      outstandingAmountPaisa: 5000,
    },
  });

  await resolveComplaint(h, complaint._id);

  const response = await applyCorrection(h, complaint._id, "Manager", {
    adjustmentType: "Discount",
    amount: "60.00",
    reason: "This discount exceeds the unpaid balance.",
  });

  assert.equal(response.status, 400, await response.clone().text());

  const savedInvoice = await h.models.Invoice.findById(invoice._id);
  const savedComplaint = await h.models.ServiceComplaint.findById(complaint._id);

  assert.equal(savedInvoice.totalAmountPaisa, 10000);
  assert.equal(savedInvoice.paidAmountPaisa, 5000);
  assert.equal(savedInvoice.outstandingAmountPaisa, 5000);
  assert.equal(savedInvoice.adjustments.length, 0);
  assert.equal(savedComplaint.billingCorrection.approved, false);
});

test("F14 billing correction rejects Paid and Void invoices", async (t) => {
  for (const status of ["Paid", "Void"]) {
    await t.test(`${status} invoice cannot be adjusted`, async (t2) => {
      const h = await startComplaintHarness(t2);
      const { invoice, complaint } = await createInvoiceChargeComplaint(h);

      await h.models.Invoice.findByIdAndUpdate(invoice._id, {
        $set: {
          status,
          ...(status === "Paid"
            ? { paidAmountPaisa: 10000, outstandingAmountPaisa: 0 }
            : {}),
        },
      });

      await resolveComplaint(h, complaint._id);

      const response = await applyCorrection(h, complaint._id, "Manager", {
        adjustmentType: "Discount",
        amount: "10.00",
        reason: "Testing invoice status restriction.",
      });

      assert.equal(response.status, 400, await response.clone().text());

      const savedInvoice = await h.models.Invoice.findById(invoice._id);
      assert.equal(savedInvoice.adjustments.length, 0);
    });
  }
});


test("F14 billing correction rolls back invoice changes if complaint save fails", async (t) => {
  const h = await startComplaintHarness(t);
  const { invoice, complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  const ServiceComplaint = h.models.ServiceComplaint;
  const originalSave = ServiceComplaint.prototype.save;

  ServiceComplaint.prototype.save = async function (...args) {
    if (
      String(this._id) === String(complaint._id) &&
      this.billingCorrection?.approved
    ) {
      throw new Error("Simulated complaint save failure");
    }

    return originalSave.apply(this, args);
  };

  try {
    const response = await applyCorrection(h, complaint._id, "Manager", {
      adjustmentType: "Discount",
      amount: "10.00",
      reason: "Testing transaction rollback.",
    });

    assert.equal(response.status, 500);
  } finally {
    ServiceComplaint.prototype.save = originalSave;
  }

  const savedInvoice = await h.models.Invoice.findById(invoice._id);
  const savedComplaint = await ServiceComplaint.findById(complaint._id);

  assert.equal(savedInvoice.totalAmountPaisa, 10000);
  assert.equal(savedInvoice.outstandingAmountPaisa, 10000);
  assert.equal(savedInvoice.adjustments.length, 0);
  assert.equal(savedComplaint.billingCorrection.approved, false);
});


test("F14 concurrent billing correction attempts apply only once", async (t) => {
  const h = await startComplaintHarness(t);
  const { invoice, complaint } = await createInvoiceChargeComplaint(h);

  await resolveComplaint(h, complaint._id);

  const data = {
    adjustmentType: "Discount",
    amount: "10.00",
    reason: "Concurrent correction test.",
  };

  const responses = await Promise.all([
    applyCorrection(h, complaint._id, "Manager", data),
    applyCorrection(h, complaint._id, "Admin", data),
  ]);

  const statuses = responses.map((response) => response.status).sort();

  assert.deepEqual(statuses, [200, 409]);

  const savedInvoice = await h.models.Invoice.findById(invoice._id);
  const savedComplaint = await h.models.ServiceComplaint.findById(complaint._id);

  assert.equal(savedInvoice.adjustments.length, 1);
  assert.equal(savedInvoice.totalAmountPaisa, 9000);
  assert.equal(savedInvoice.outstandingAmountPaisa, 9000);
  assert.equal(savedComplaint.billingCorrection.approved, true);
});