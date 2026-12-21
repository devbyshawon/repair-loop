const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

// Test settings apply only to this process.
process.env.JWT_SECRET = crypto.randomUUID();
process.env.NODE_ENV = "development";
process.env.ENABLE_PURCHASE_DEMO_OFFERS = "true";

const User = require("../src/models/User");
const Part = require("../src/models/Part");
const StockMovement = require("../src/models/StockMovement");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const ReplenishmentPlan = require("../src/models/ReplenishmentPlan");
const replenishmentRoutes = require("../src/routes/replenishmentRoutes");

const databaseName =
    `f12api_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

const roles = [
    "Customer",
    "Technician",
    "Delivery Staff",
    "Inventory Officer",
    "Manager",
    "Admin",
];

const users = {};
const tokens = {};

let server;
let baseUrl;
let databaseReady = false;
let passed = 0;
let part;
let plan;

const test = async (name, action) => {
    await action();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const request = async (
    method,
    route,
    token,
    body,
    expectedStatus = 200
) => {
    const headers = {};

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${baseUrl}${route}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    });

    const data = await response.json();

    assert.equal(
        response.status,
        expectedStatus,
        `${method} ${route}: ${JSON.stringify(data)}`
    );

    return data;
};

const planBody = (overrides = {}) => ({
    title: "API restocking test",
    operationKey: crypto.randomUUID(),
    items: [{
        partId: String(part._id),
        targetLevel: 6,
        plannedQuantity: 4,
    }],
    ...overrides,
});

const main = async () => {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing from server/.env.");
    }

    await mongoose.connect(process.env.MONGO_URI, {
        dbName: databaseName,
    });

    databaseReady = true;

    for (const model of [
        User,
        Part,
        StockMovement,
        PurchaseOrder,
        ReplenishmentPlan,
    ]) {
        await model.init();
    }

    const password = await bcrypt.hash(
        crypto.randomUUID(),
        4
    );

    for (let index = 0; index < roles.length; index += 1) {
        const role = roles[index];

        users[role] = await User.create({
            fullName: `API Test ${role}`,
            email: `f12-role-${index}@example.test`,
            phone: `0170000000${index}`,
            password,
            role,
            acceptedTerms: true,
            isEmailVerified: true,
        });

        tokens[role] = jwt.sign(
            { id: String(users[role]._id) },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );
    }

    part = await Part.create({
        partCode: "TEST-ONEPLUS-NORD-SCREEN",
        name: "OnePlus Nord Screen",
        description: "Temporary API test part.",
        compatibleModels: ["OnePlus Nord"],
        unitCost: 2700,
        reorderLevel: 4,
        availableQuantity: 2,
    });

    await Part.create({
        partCode: "TEST-A14-SCREEN",
        name: "Samsung Galaxy A14 Screen",
        description: "Temporary other part.",
        compatibleModels: ["Samsung Galaxy A14"],
        unitCost: 2500,
        reorderLevel: 5,
    });

    const app = express();
    app.use(express.json());
    app.use("/api/replenishment-plans", replenishmentRoutes);

    app.use((error, req, res, next) => {
        void next;
        res.status(500).json({
            success: false,
            message: "Unexpected API test error.",
        });
    });

    server = await new Promise((resolve, reject) => {
        const listener = app.listen(0, "127.0.0.1", () => {
            resolve(listener);
        });
        listener.once("error", reject);
    });

    baseUrl =
        `http://127.0.0.1:${server.address().port}/api/replenishment-plans`;

    const officerToken = tokens["Inventory Officer"];
    const managerToken = tokens.Manager;
    const adminToken = tokens.Admin;
    const fakeId = String(new mongoose.Types.ObjectId());

    await test("Missing, invalid and expired tokens are rejected.", async () => {
        await request("GET", "/session", null, undefined, 401);
        await request("GET", "/session", "invalid", undefined, 401);

        const expired = jwt.sign(
            { id: String(users.Manager._id) },
            process.env.JWT_SECRET,
            { expiresIn: -1 }
        );

        await request("GET", "/session", expired, undefined, 401);
    });

    await test("Only authorised staff roles can view plans and stock.", async () => {
        for (const role of roles) {
            const allowed = [
                "Inventory Officer",
                "Manager",
                "Admin",
            ].includes(role);

            for (const route of ["/session", "/", "/parts"]) {
                await request(
                    "GET",
                    route,
                    tokens[role],
                    undefined,
                    allowed ? 200 : 403
                );
            }
        }
    });

    await test("Every mutation endpoint enforces role permissions.", async () => {
        const actions = [
            {
                route: "/suggestions",
                method: "POST",
                allowed: ["Inventory Officer", "Admin"],
            },
            {
                route: "/",
                method: "POST",
                allowed: ["Inventory Officer", "Admin"],
            },
            {
                route: `/${fakeId}/review`,
                method: "PATCH",
                allowed: ["Manager", "Admin"],
            },
            {
                route: `/${fakeId}/items/${fakeId}/orders`,
                method: "POST",
                allowed: ["Inventory Officer", "Admin"],
            },
        ];

        for (const action of actions) {
            for (const role of roles) {
                if (!action.allowed.includes(role)) {
                    await request(
                        action.method,
                        action.route,
                        tokens[role],
                        {},
                        403
                    );
                }
            }
        }

        await request("GET", "/offers", managerToken, undefined, 403);
        await request("GET", "/offers", officerToken);
        await request("GET", "/offers", adminToken);
    });

    await test("Token claims cannot override the stored role.", async () => {
        const forgedRole = jwt.sign(
            {
                id: String(users.Customer._id),
                role: "Admin",
            },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

        await request(
            "GET",
            "/session",
            forgedRole,
            undefined,
            403
        );
    });

    await test("Deactivation and role changes take effect immediately.", async () => {
        await User.updateOne(
            { _id: users["Inventory Officer"]._id },
            { $set: { isActive: false } }
        );

        await request("GET", "/session", officerToken, undefined, 403);

        await User.updateOne(
            { _id: users["Inventory Officer"]._id },
            { $set: { isActive: true, role: "Customer" } }
        );

        await request("GET", "/session", officerToken, undefined, 403);

        await User.updateOne(
            { _id: users["Inventory Officer"]._id },
            { $set: { role: "Inventory Officer" } }
        );

        await request("GET", "/session", officerToken);
    });

    await test("Suggestions use stored stock and validate input.", async () => {
        const result = await request(
            "POST",
            "/suggestions",
            officerToken,
            {
                items: [{
                    partId: String(part._id),
                    targetLevel: 6,
                    availableQuantity: 999,
                }],
            }
        );

        assert.equal(result.items[0].availableQuantity, 2);
        assert.equal(result.items[0].suggestedQuantity, 4);

        await request(
            "POST",
            "/suggestions",
            officerToken,
            { items: [] },
            400
        );
    });

    await test("Creation preserves the authenticated actor and computed snapshot.", async () => {
        const result = await request(
            "POST",
            "/",
            officerToken,
            planBody({
                createdBy: String(users.Admin._id),
                status: "APPROVED",
                reviewedBy: String(users.Manager._id),
            }),
            201
        );

        plan = result.data;

        assert.equal(plan.status, "PENDING");
        assert.equal(
            String(plan.createdBy),
            String(users["Inventory Officer"]._id)
        );
        assert.equal(plan.reviewedBy, null);
        assert.equal(plan.items[0].suggestedQuantity, 4);
    });

    await test("Changed quantities require an explanation.", async () => {
        await request(
            "POST",
            "/",
            officerToken,
            planBody({
                items: [{
                    partId: String(part._id),
                    targetLevel: 6,
                    plannedQuantity: 5,
                }],
            }),
            409
        );
    });

    const orderRoute = () =>
        `/${plan._id}/items/${plan.items[0]._id}/orders`;

    const orderBody = (quantity, extra = {}) => ({
        offerReference: "DEMO-F6-ONEPLUS-001",
        orderedQuantity: quantity,
        operationKey: crypto.randomUUID(),
        ...extra,
    });

    await test("An unapproved plan cannot create an order.", async () => {
        await request(
            "POST",
            orderRoute(),
            officerToken,
            orderBody(1),
            409
        );
    });

    await test("Manager review retains the authenticated reviewer.", async () => {
        const result = await request(
            "PATCH",
            `/${plan._id}/review`,
            managerToken,
            {
                decision: "APPROVED",
                reviewReason: "Approve this restocking requirement.",
                reviewerId: String(users.Admin._id),
            }
        );

        assert.equal(result.data.status, "APPROVED");
        assert.equal(
            String(result.data.reviewedBy),
            String(users.Manager._id)
        );

        await request(
            "PATCH",
            `/${plan._id}/review`,
            managerToken,
            {
                decision: "REJECTED",
                reviewReason: "Second review attempt.",
            },
            409
        );
    });

    await test("Plan orders validate the part and retain their authenticated actor.", async () => {
        await request(
            "POST",
            orderRoute(),
            officerToken,
            orderBody(1, {
                offerReference: "DEMO-F6-A14-001",
            }),
            409
        );

        const result = await request(
            "POST",
            orderRoute(),
            officerToken,
            orderBody(3, {
                createdBy: String(users.Admin._id),
            }),
            201
        );

        assert.equal(result.data.approvalStatus, "PENDING");
        assert.equal(
            String(result.data.createdBy),
            String(users["Inventory Officer"]._id)
        );
        assert.equal(String(result.data.replenishmentPlan), plan._id);
    });

    await test("Excess quantities and duplicate submissions are rejected.", async () => {
        await request(
            "POST",
            orderRoute(),
            officerToken,
            orderBody(2),
            409
        );

        const body = orderBody(1);

        await request(
            "POST",
            orderRoute(),
            officerToken,
            body,
            201
        );

        await request(
            "POST",
            orderRoute(),
            officerToken,
            body,
            409
        );
    });

    await test("Plan details, purchasing records and filters return expected results.", async () => {
        const details = await request(
            "GET",
            `/${plan._id}`,
            managerToken
        );

        assert.equal(details.data._id, plan._id);

        const purchasing = await request(
            "GET",
            `/${plan._id}/purchasing`,
            managerToken
        );

        assert.equal(purchasing.items[0].allocatedQuantity, 4);
        assert.equal(purchasing.items[0].remainingQuantity, 0);
        assert.equal(purchasing.orders.length, 2);

        const listed = await request(
            "GET",
            "/?status=APPROVED",
            officerToken
        );

        assert.equal(listed.pagination.total, 1);

        await request("GET", "/?status=INVALID", officerToken, undefined, 400);
        await request("GET", "/?page=0", officerToken, undefined, 400);
        await request("GET", "/bad-id", officerToken, undefined, 400);
        await request("GET", `/${fakeId}`, officerToken, undefined, 404);

        for (const role of ["Customer", "Technician", "Delivery Staff"]) {
            await request(
                "GET",
                `/${plan._id}/purchasing`,
                tokens[role],
                undefined,
                403
            );
        }
    });

    await test("Admin can prepare and review plans while self-review stays blocked.", async () => {
        const created = await request(
            "POST",
            "/",
            adminToken,
            planBody({
                items: [{
                    partId: String(part._id),
                    targetLevel: 10,
                    plannedQuantity: 4,
                }],
            }),
            201
        );

        await request(
            "PATCH",
            `/${created.data._id}/review`,
            adminToken,
            {
                decision: "APPROVED",
                reviewReason: "Self-review attempt.",
            },
            403
        );

        const officerPlan = await request(
            "POST",
            "/",
            officerToken,
            planBody({
                items: [{
                    partId: String(part._id),
                    targetLevel: 10,
                    plannedQuantity: 4,
                }],
            }),
            201
        );

        await request(
            "PATCH",
            `/${officerPlan.data._id}/review`,
            adminToken,
            {
                decision: "REJECTED",
                reviewReason: "Admin review of another user's plan.",
            }
        );

        const currentPart = await Part.findById(part._id);
        assert.equal(currentPart.availableQuantity, 2);
        assert.equal(await StockMovement.countDocuments(), 0);
        assert.equal(await PurchaseOrder.countDocuments(), 2);
    });

    console.log(`All ${passed} replenishment API tests passed.`);
};

main()
    .catch((error) => {
        console.error("FAIL:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        try {
            if (server) {
                await new Promise((resolve, reject) => {
                    server.close((error) => {
                        if (error) reject(error);
                        else resolve();
                    });
                });
            }
        } finally {
            try {
                if (
                    databaseReady &&
                    mongoose.connection.name === databaseName &&
                    databaseName.startsWith("f12api_")
                ) {
                    await mongoose.connection.dropDatabase();
                    console.log("Temporary test database removed.");
                }
            } catch (error) {
                console.error("Cleanup failed:", error.message);
                process.exitCode = 1;
            } finally {
                await mongoose.disconnect();
            }
        }
    });