const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startComplaintHarness } = require("./helpers/complaintHarness");

test("F14 complaint ownership, role access and investigation workflow", async (t) => {
  const h = await startComplaintHarness(t);

  const repairCase = await h.createCase("Customer");
  const otherCase = await h.createCase("Customer2");

  const create = await h.request("Customer", "", {
    method: "POST",
    json: {
      repairCase: String(repairCase._id),
      category: "Service Delay",
      subject: "Repair taking too long",
      description: "My repair has not progressed within the agreed time.",
    },
  });

  assert.equal(create.status, 201);
  const created = (await create.json()).complaint;
  assert.equal(created.status, "Submitted");
  assert.equal(created.category, "Service Delay");

  const id = created._id;

  await t.test("customer lists only their own complaints", async () => {
    const own = await h.request("Customer");
    assert.equal(own.status, 200);

    const ownBody = await own.json();
    assert.equal(ownBody.count, 1);
    assert.equal(ownBody.complaints[0]._id, id);

    const other = await h.request("Customer2", `/${id}`);
    assert.equal(other.status, 404);
  });

  await t.test("roles without F14 access are rejected", async () => {
    for (const role of ["Technician", "Inventory Officer", "Delivery Staff"]) {
      assert.equal((await h.request(role)).status, 403);
      assert.equal((await h.request(role, `/${id}`)).status, 403);

      assert.equal(
        (await h.request(role, "", {
          method: "POST",
          json: {
            repairCase: String(repairCase._id),
            category: "Other",
            subject: "Unauthorized complaint",
            description: "This request should not be accepted.",
          },
        })).status,
        403
      );
    }
  });

  await t.test("manager and admin can inspect complaints", async () => {
    for (const role of ["Manager", "Admin"]) {
      assert.equal((await h.request(role, `/${id}`)).status, 200);
      assert.equal((await h.request(role)).status, 200);
    }
  });

  await t.test("invalid complaint data and missing invoice are rejected", async () => {
    assert.equal(
      (await h.request("Customer", "", {
        method: "POST",
        json: {},
      })).status,
      400
    );

    assert.equal(
      (await h.request("Customer", "", {
        method: "POST",
        json: {
          repairCase: String(repairCase._id),
          category: "Invalid Category",
          subject: "Invalid category",
          description: "This category should not be accepted.",
        },
      })).status,
      400
    );

    assert.equal(
      (await h.request("Customer", "", {
        method: "POST",
        json: {
          repairCase: String(repairCase._id),
          category: "Invoice Charge",
          subject: "Invoice dispute",
          description: "I disagree with the invoice charge.",
        },
      })).status,
      400
    );

    assert.notEqual(String(otherCase._id), String(repairCase._id));
  });

  await t.test("investigation, customer response and resolution workflow", async () => {
    const review = await h.request("Manager", `/${id}/review`, {
      method: "PATCH",
      json: {
        status: "Awaiting Customer",
        findings: "The repair is delayed pending clarification.",
        customerMessage: "Please provide the additional information.",
      },
    });

    assert.equal(review.status, 200);
    assert.equal((await review.json()).complaint.status, "Awaiting Customer");

    const response = await h.request("Customer", `/${id}/customer-response`, {
      method: "POST",
      json: { message: "I have provided the requested information." },
    });

    assert.equal(response.status, 200);
    assert.equal((await response.json()).complaint.status, "Under Review");

    const resolved = await h.request("Admin", `/${id}/resolution`, {
      method: "PATCH",
      json: {
        decision: "Resolved",
        response: "The complaint has been investigated and resolved.",
        findings: "The delay was confirmed.",
        correctiveAction: "The repair has been prioritized.",
      },
    });

    assert.equal(resolved.status, 200);
    assert.equal((await resolved.json()).complaint.status, "Resolved");
  });

  await t.test("customer cannot investigate or resolve complaints", async () => {
    assert.equal(
      (await h.request("Customer", `/${id}/review`, {
        method: "PATCH",
        json: { status: "Under Review" },
      })).status,
      403
    );

    assert.equal(
      (await h.request("Customer", `/${id}/resolution`, {
        method: "PATCH",
        json: {
          decision: "Resolved",
          response: "Attempted customer resolution.",
        },
      })).status,
      403
    );
  });
});

test("F14 evidence upload is persisted and access-controlled", async (t) => {
  const h = await startComplaintHarness(t);
  const repairCase = await h.createCase("Customer");

  const form = new FormData();
  form.set("complaint", JSON.stringify({
    repairCase: String(repairCase._id),
    category: "Other",
    subject: "Evidence upload test",
    description: "Testing complaint evidence persistence.",
  }));
  form.append(
    "evidence",
    new Blob([h.png], { type: "image/png" }),
    "evidence.png"
  );

  const response = await h.request("Customer", "", {
    method: "POST",
    body: form,
  });

  assert.equal(response.status, 201);

  const complaint = (await response.json()).complaint;
  assert.equal(complaint.evidence.length, 1);
  assert.equal(complaint.evidence[0].data, undefined);

  const evidenceId = complaint.evidence[0]._id;

  const download = await h.request(
    "Customer",
    `/${complaint._id}/evidence/${evidenceId}`
  );

  assert.equal(download.status, 200);
  assert.equal(download.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), h.png);

  assert.equal(
    (await h.request(
      "Customer2",
      `/${complaint._id}/evidence/${evidenceId}`
    )).status,
    404
  );
});