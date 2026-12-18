const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../src/models/User");
const LoanDevice = require("../src/models/LoanDevice");
const app = require("../src/app");

const TEST_DATABASE = "repairloop_yeana_f4_tests";
const prefix = `F4-MGMT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
const roles = [
  "Manager", "Admin", "Customer", "Technician",
  "Inventory Officer", "Delivery Staff", "Manager",
];
const userIds = roles.map(() => new mongoose.Types.ObjectId());
let server;
let safeToClean = false;
let passed = 0;

function pass(message) {
  passed += 1;
  console.log(`PASS: ${message}`);
}

function tokenFor(index, claimedRole = roles[index]) {
  return jwt.sign(
    { id: String(userIds[index]), role: claimedRole },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" }
  );
}

async function runTests() {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Run this script in development only.");
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "your_long_random_secret") {
      throw new Error("Configure JWT_SECRET before testing.");
    }
    const uri = new URL(process.env.MONGO_URI);
    if (!["", "/", "/repairloop_yeana_dev"].includes(uri.pathname)) {
      throw new Error("Unexpected MongoDB URI database path. Refusing to run tests.");
    }
    uri.pathname = `/${TEST_DATABASE}`;
    await mongoose.connect(uri.toString());
    if (mongoose.connection.name !== TEST_DATABASE) {
      throw new Error("Unexpected test database.");
    }
    safeToClean = true;
    await User.init();
    await LoanDevice.init();

    const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 12);
    await User.create(roles.map((role, index) => ({
      _id: userIds[index],
      fullName: `F4 Pool API User ${index + 1}`,
      email: `${prefix.toLowerCase()}-${index}@example.test`,
      phone: "01000000000",
      password,
      role,
      authProvider: "local",
      isEmailVerified: true,
      isActive: index !== 6,
      acceptedTerms: true,
    })));

    await new Promise((resolve, reject) => {
      server = app.listen(0, "127.0.0.1");
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const root = "/api/loan-devices";
    const unusedId = String(new mongoose.Types.ObjectId());
    const details = {
      deviceCode: `${prefix}-MAIN`,
      name: "F4 Pool API Laptop",
      category: "Laptop",
      brand: "Test",
      model: "Test model",
      condition: "Good",
      accessories: ["Charger"],
      status: "Available",
    };

    async function call(method, route, token, body) {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(`${baseUrl}${route}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json() };
    }

    async function assertBlocked(token, expectedStatus) {
      for (const [method, route, body] of [
        ["GET", `${root}/manage`, undefined],
        ["POST", root, details],
        ["PATCH", `${root}/${unusedId}`, { name: "Forbidden edit" }],
      ]) {
        const result = await call(method, route, token, body);
        assert.equal(result.status, expectedStatus, `${method} ${route}`);
      }
    }

    await assertBlocked(undefined, 401);
    pass("all three management endpoints require authentication.");
    await assertBlocked("invalid-token", 401);
    pass("invalid tokens cannot access management endpoints.");

    for (const index of [2, 3, 4, 5]) {
      await assertBlocked(tokenFor(index), 403);
    }
    pass("Customer, Technician, Inventory Officer and Delivery Staff are blocked.");
    await assertBlocked(tokenFor(2, "Admin"), 403);
    pass("a forged Admin role claim cannot override the database role.");
    await assertBlocked(tokenFor(6), 403);
    pass("a deactivated Manager is blocked from all management endpoints.");
    assert.equal(await LoanDevice.countDocuments({ deviceCode: details.deviceCode }), 0);
    pass("denied creation attempts do not create a device.");

    const managerToken = tokenFor(0);
    const adminToken = tokenFor(1);
    let result = await call("POST", root, managerToken, {
      ...details,
      deviceCode: ` ${details.deviceCode.toLowerCase()} `,
      name: ` ${details.name} `,
    });
    assert.equal(result.status, 201);
    assert.equal(result.data.success, true);
    assert.equal(result.data.device.deviceCode, details.deviceCode);
    assert.equal(result.data.device.name, details.name);
    assert.equal(result.data.device.activeLoan, null);
    const mainId = result.data.device._id;
    pass("Manager can create a device through the existing validation service.");

    result = await call("POST", root, adminToken, {
      ...details, deviceCode: `${prefix}-ADMIN`, name: "Admin-created test device",
    });
    assert.equal(result.status, 201);
    const adminDeviceId = result.data.device._id;
    pass("Admin can create a device.");

    for (const token of [managerToken, adminToken]) {
      result = await call("GET", `${root}/manage`, token);
      assert.equal(result.status, 200);
      assert.equal(result.data.success, true);
      assert.equal(result.data.count, result.data.devices.length);
      assert.ok(result.data.devices.some((device) => device._id === mainId));
      assert.ok(result.data.devices.some((device) => device._id === adminDeviceId));
    }
    pass("Manager and Admin can list the managed pool.");

    result = await call("PATCH", `${root}/${mainId}`, managerToken, {
      name: "Updated API Laptop", status: "Unavailable", accessories: ["Charger", "Case"],
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.device.name, "Updated API Laptop");
    assert.equal(result.data.device.status, "Unavailable");
    assert.deepEqual(result.data.device.accessories, ["Charger", "Case"]);
    pass("Manager can update device details and manual availability.");

    result = await call("PATCH", `${root}/${mainId}`, adminToken, { status: "Available" });
    assert.equal(result.status, 200);
    assert.equal(result.data.device.status, "Available");
    pass("Admin can update manual availability.");

    result = await call("POST", root, managerToken, {
      ...details, deviceCode: details.deviceCode.toLowerCase(),
    });
    assert.equal(result.status, 409);
    result = await call("PATCH", `${root}/${adminDeviceId}`, adminToken, {
      deviceCode: details.deviceCode.toLowerCase(),
    });
    assert.equal(result.status, 409);
    const unchangedAdminDevice = await LoanDevice.findById(adminDeviceId);
    assert.equal(unchangedAdminDevice.deviceCode, `${prefix}-ADMIN`);
    pass("duplicate codes return 409 for both creation and editing.");

    for (const changes of [
      { status: "Issued" },
      { activeLoan: String(new mongoose.Types.ObjectId()) },
      { actorId: String(userIds[2]) },
      { role: "Admin" },
      {},
    ]) {
      result = await call("PATCH", `${root}/${mainId}`, managerToken, changes);
      assert.equal(result.status, 400);
    }
    result = await call("POST", root, managerToken, {
      ...details, deviceCode: `${prefix}-SPOOF`, actorId: String(userIds[2]),
    });
    assert.equal(result.status, 400);
    assert.equal(await LoanDevice.countDocuments({ deviceCode: `${prefix}-SPOOF` }), 0);
    const unchangedMainDevice = await LoanDevice.findById(mainId);
    assert.equal(unchangedMainDevice.name, "Updated API Laptop");
    assert.equal(unchangedMainDevice.status, "Available");
    assert.equal(unchangedMainDevice.activeLoan, null);
    pass("manual lifecycle changes, identity fields and empty edits are rejected.");

    result = await call("PATCH", `${root}/invalid-id`, managerToken, { name: "Invalid" });
    assert.equal(result.status, 400);
    result = await call("PATCH", `${root}/${unusedId}`, managerToken, { name: "Missing" });
    assert.equal(result.status, 404);
    pass("invalid and missing device IDs return 400 and 404.");

    const lockedIds = [];
    for (const [index, status] of ["Reserved", "Issued", "AwaitingInspection"].entries()) {
      const activeLoan = new mongoose.Types.ObjectId();
      const device = await LoanDevice.create({
        ...details,
        deviceCode: `${prefix}-LOCK-${index}`,
        name: `Locked test device ${index}`,
        status,
        activeLoan,
      });
      lockedIds.push(String(device._id));
      result = await call("PATCH", `${root}/${device._id}`, managerToken, {
        name: "This edit must fail", status: "Available",
      });
      assert.equal(result.status, 409);
      const unchanged = await LoanDevice.findById(device._id);
      assert.equal(unchanged.status, status);
      assert.equal(unchanged.name, `Locked test device ${index}`);
      assert.equal(String(unchanged.activeLoan), String(activeLoan));
    }
    pass("reserved, issued and inspection devices cannot be edited or released.");

    result = await call("GET", `${root}/manage`, adminToken);
    assert.equal(result.status, 200);
    for (const id of lockedIds) {
      assert.ok(result.data.devices.some((device) => device._id === id));
    }
    pass("the staff pool includes devices that are unavailable for customer browsing.");

    await User.updateOne({ _id: userIds[0] }, { $set: { role: "Customer" } });
    result = await call("GET", `${root}/manage`, managerToken);
    assert.equal(result.status, 403);
    pass("a role change in the database takes effect for an existing token.");

    console.log(`All ${passed} loan-device management API tests passed.`);
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
      if (safeToClean) {
        await LoanDevice.deleteMany({ deviceCode: { $regex: `^${prefix}-` } });
        await User.deleteMany({ _id: { $in: userIds } });
        console.log("Temporary test records removed.");
      }
    } catch (error) {
      console.error("Test cleanup failed:", error.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
}

runTests();
