const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const User = require("../../src/models/User");
const RepairCase = require("../../src/models/RepairCase");
const Invoice = require("../../src/models/Invoice");
const ServiceComplaint = require("../../src/models/ServiceComplaint");
const { intakeFields } = require("../../src/utils/intakeMedia");
const complaintRoutes = require("../../src/routes/complaintRoutes");

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3XcAAAAASUVORK5CYII=",
  "base64"
);

const sampleCase = () => ({
  customer: { name: "Complaint Test Customer" },
  device: {
    category: "Laptop",
    brand: "Dell",
    model: "Inspiron 15",
    reportedFaults: "Not charging",
    accessories: ["Charger"],
  },
  intake: { method: "Walk-in" },
});

async function startComplaintHarness(t) {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString("hex");

  const database = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });

  await mongoose.connect(database.getUri());

  await Promise.all([
    User.init(),
    RepairCase.init(),
    Invoice.init(),
    ServiceComplaint.init(),
  ]);

  const roles = ["Customer", "Customer2", "Manager", "Admin", "Technician", "Inventory Officer", "Delivery Staff"];
  const users = new Map();
  for (const role of roles) {
    const user = await User.create({
      fullName: `${role} Test`,
      email: `${role.replaceAll(" ", "").toLowerCase()}@example.test`,
      role: role.replace(/2$/, ""),
      authProvider: "google",
      googleId: `complaint-test-${role.replaceAll(" ", "").toLowerCase()}`,
      acceptedTerms: true,
      isEmailVerified: true,
    });

    users.set(role, user);
  }

  const app = express();
  app.use(express.json());
  app.use("/api/complaints", complaintRoutes);
  app.use((error, _req, res, _next) => {
    res.status(500).json({ message: error.message });
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  const base = `http://127.0.0.1:${server.address().port}/api/complaints`;

  const token = (role) =>
    jwt.sign(
      { id: String(users.get(role)._id) },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

  const request = (role, path = "", options = {}) => {
    const { json, ...rest } = options;

    return fetch(base + path, {
      ...rest,
      headers: {
        ...(role ? { Authorization: `Bearer ${token(role)}` } : {}),
        ...(json !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
      ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    });
  };

  const createCase = async (role) => {
    const customer = users.get(role);

    return RepairCase.create({
      ...intakeFields(sampleCase()),
      customerUser: customer._id,
    });
  };

  const createInvoice = async (role, repairCase) => {
    const customer = users.get(role);

    return Invoice.create({
      invoiceNumber: `INV-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      repairCase: repairCase._id,
      customer: customer._id,
      quotationVersion: 1,
      items: [{
        description: "Replacement connector",
        itemType: "Part",
        quantity: 1,
        unitPricePaisa: 10000,
        lineTotalPaisa: 10000,
      }],
      subtotalPaisa: 10000,
      adjustments: [],
      totalAmountPaisa: 10000,
      paidAmountPaisa: 0,
      outstandingAmountPaisa: 10000,
      currency: "BDT",
      createdBy: users.get("Manager")._id,
    });
  };

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await database.stop();

    if (oldSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = oldSecret;
    }
  });

  return {
    users,
    base,
    token,
    request,
    createCase,
    createInvoice,
    png,
    models: { Invoice, ServiceComplaint },
  };
}

module.exports = { startComplaintHarness };