const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

require("dotenv").config({
    path: path.join(__dirname, "../.env"),
});

const User = require("../src/models/User");
const Part = require("../src/models/Part");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const PurchaseReceipt = require("../src/models/PurchaseReceipt");
const PurchaseCancellation = require("../src/models/PurchaseCancellation");
const StockMovement = require("../src/models/StockMovement");
const SupplierClaim = require("../src/models/SupplierClaim");
const SupplierClaimEvent = require("../src/models/SupplierClaimEvent");
const Settlement = require("../src/models/SupplierClaimSettlement");

const {
    recordPurchaseReceipt,
} = require("../src/services/purchaseReceiptService");

const databaseName =
    `f11api_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;

const roles = [
    "Customer",
    "Manager",
    "Technician",
    "Inventory Officer",
    "Delivery Staff",
    "Admin",
];

const users = {};
const tokens = {};

let server;
let baseUrl;
let passed = 0;

const test = async (name, run) => {
    await run();
    passed += 1;
    console.log(`PASS: ${name}`);
};

const tokenFor = (user, extra = {}) =>
    jwt.sign(
        {
            id: user._id.toString(),
            ...extra,
        },
        process.env.JWT_SECRET,
        { expiresIn: "10m" }
    );

const request = async (
    method,
    route,
    { role, token, body, expected } = {}
) => {
    const authToken = token ?? (role ? tokens[role] : undefined);
    const headers = {};

    if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
    }

    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${baseUrl}${route}`, {
        method,
        headers,
        ...(body !== undefined
            ? { body: JSON.stringify(body) }
            : {}),
        signal: AbortSignal.timeout(15000),
        redirect: "error",
    });

    const result = await response.json();

    assert.equal(
        response.status,
        expected,
        `${method} ${route}: ${result.message || "Unexpected response"}`
    );

    return result;
};

const createAccounts = async () => {
    const password = await bcrypt.hash(
        crypto.randomUUID(),
        4
    );

    for (const role of roles) {
        const user = await User.create({
            fullName: `API Test ${role}`,
            email: `${crypto.randomUUID()}@example.test`,
            phone: "01000000000",
            password,
            role,
            isActive: true,
            isEmailVerified: true,
            acceptedTerms: true,
            authProvider: "local",
        });

        users[role] = user;
        tokens[role] = tokenFor(user);
    }
};

const createFixture = async (damagedOnArrival = false) => {
    const part = await Part.create({
        partCode: `API-${crypto.randomUUID()}`,
        name: "Temporary API test part",
        description: "Isolated claim API fixture.",
        compatibleModels: ["Test phone"],
        unitCost: 100,
        reorderLevel: 1,
        availableQuantity: 0,
    });

    const order = await PurchaseOrder.create({
        part: part._id,
        createdBy: users["Inventory Officer"]._id,
        orderedQuantity: 2,
        approvalStatus: "APPROVED",
        emailStatus: "SENT",
        emailAcceptedAt: new Date(),
        selectedOffer: {
            source: "DEMO",
            reference: `API-${crypto.randomUUID()}`,
            supplierName: "Original sample supplier",
            specification: "Test part",
            offeredQuantity: 2,
            unitCostMinor: 10000,
            deliveryChargeMinor: 0,
            expectedDeliveryDate: new Date(),
            warrantyTerms: "Original sample warranty",
        },
    });

    // Simulated email acceptance. No API email request is made.
    const { receipt } = await recordPurchaseReceipt({
        orderId: order._id.toString(),
        recordedBy: users["Inventory Officer"]._id.toString(),
        acceptedQuantity: damagedOnArrival ? 0 : 2,
        damagedQuantity: damagedOnArrival ? 2 : 0,
        reason: "Isolated API test delivery.",
        receivedAt: new Date().toISOString(),
        operationKey: crypto.randomUUID(),
    });

    return { part, order, receipt, damagedOnArrival };
};

const claimBody = (fixture, extra = {}) => ({
    receiptId: fixture.receipt._id.toString(),
    origin: fixture.damagedOnArrival
        ? "DAMAGED_ON_ARRIVAL"
        : "ACCEPTED_STOCK",
    quantity: 2,
    defectDescription: "Both sample parts failed inspection.",
    evidenceNote: "Sample inspection notes document the defects.",
    requestedResolution: "REPLACEMENT",
    operationKey: crypto.randomUUID(),
    ...extra,
});

const actionBody = (extra = {}) => ({
    note: "Isolated API test action.",
    operationKey: crypto.randomUUID(),
    ...extra,
});

const settlementBody = (extra = {}) =>
    actionBody({
        quantity: 2,
        externalReference: `SAMPLE-${crypto.randomUUID()}`,
        occurredAt: new Date().toISOString(),
        ...extra,
    });

const runTests = async () => {
    await test("Missing, invalid and expired authentication is rejected.", async () => {
        await request("GET", "/session", { expected: 401 });

        await request("GET", "/session", {
            token: "invalid-token",
            expected: 401,
        });

        const expired = jwt.sign(
            { id: users.Admin._id.toString() },
            process.env.JWT_SECRET,
            { expiresIn: -1 }
        );

        await request("GET", "/session", {
            token: expired,
            expected: 401,
        });

        const missingUser = jwt.sign(
            { id: new mongoose.Types.ObjectId().toString() },
            process.env.JWT_SECRET,
            { expiresIn: "10m" }
        );

        await request("GET", "/session", {
            token: missingUser,
            expected: 401,
        });
    });

    await test("Only the three authorised staff roles can view claim sessions.", async () => {
        for (const role of roles) {
            const allowed = [
                "Inventory Officer",
                "Manager",
                "Admin",
            ].includes(role);

            const result = await request("GET", "/session", {
                role,
                expected: allowed ? 200 : 403,
            });

            if (allowed) {
                assert.equal(result.user.role, role);
                assert.equal(
                    result.permissions.canManageClaims,
                    role === "Inventory Officer" || role === "Admin"
                );
                assert.equal(
                    result.permissions.canReviewClaims,
                    role === "Manager" || role === "Admin"
                );
            }
        }
    });

    await test("Every mutation endpoint enforces its role permissions.", async () => {
        const manageRoles = ["Inventory Officer", "Admin"];
        const reviewRoles = ["Manager", "Admin"];

        const routes = [
            ["/", manageRoles],
            ["/invalid/submit", manageRoles],
            ["/invalid/responses", manageRoles],
            ["/invalid/returns", manageRoles],
            ["/invalid/replacements", manageRoles],
            ["/invalid/decision", reviewRoles],
            ["/invalid/credits", reviewRoles],
            ["/invalid/close", reviewRoles],
        ];

        for (const [route, allowedRoles] of routes) {
            for (const role of roles) {
                await request("POST", route, {
                    role,
                    body: {},
                    // Authorised requests reach input validation.
                    expected: allowedRoles.includes(role) ? 400 : 403,
                });
            }
        }
    });

    await test("Read endpoints enforce roles and validate identifiers.", async () => {
        const routes = [
            ["/", 200],
            ["/receipts?orderId=invalid", 400],
            ["/invalid", 400],
            ["/invalid/history", 400],
        ];

        for (const role of roles) {
            const allowed = [
                "Inventory Officer",
                "Manager",
                "Admin",
            ].includes(role);

            for (const [route, allowedStatus] of routes) {
                await request("GET", route, {
                    role,
                    expected: allowed ? allowedStatus : 403,
                });
            }
        }
    });

    await test("A token cannot override the user's stored role.", async () => {
        const forgedRoleToken = tokenFor(
            users.Customer,
            { role: "Admin" }
        );

        await request("GET", "/session", {
            token: forgedRoleToken,
            expected: 403,
        });
    });

    await test("Account deactivation and role changes take effect immediately.", async () => {
        const officer = users["Inventory Officer"];

        try {
            await User.updateOne(
                { _id: officer._id },
                { $set: { isActive: false } }
            );

            await request("GET", "/session", {
                role: "Inventory Officer",
                expected: 403,
            });

            await User.updateOne(
                { _id: officer._id },
                { $set: { isActive: true, role: "Manager" } }
            );

            await request("POST", "/", {
                role: "Inventory Officer",
                body: {},
                expected: 403,
            });

            const result = await request("GET", "/session", {
                role: "Inventory Officer",
                expected: 200,
            });

            assert.equal(result.user.role, "Manager");
        } finally {
            await User.updateOne(
                { _id: officer._id },
                { $set: { isActive: true, role: "Inventory Officer" } }
            );
        }
    });

    let fixture;
    let claimId;

    await test("Receipt lookup shows the available claim quantity.", async () => {
        fixture = await createFixture();

        const result = await request(
            "GET",
            `/receipts?orderId=${fixture.order._id}`,
            {
                role: "Inventory Officer",
                expected: 200,
            }
        );

        assert.equal(result.data.length, 1);
        assert.equal(result.data[0].claimableAcceptedQuantity, 2);
        assert.equal(result.data[0].claimableDamagedQuantity, 0);
    });

    await test("Creation uses the authenticated actor and stored supplier terms.", async () => {
        const body = claimBody(fixture, {
            createdBy: users.Admin._id.toString(),
            supplierName: "Untrusted supplied name",
            unitCostMinor: 1,
            status: "CLOSED",
        });

        const result = await request("POST", "/", {
            role: "Inventory Officer",
            body,
            expected: 201,
        });

        claimId = result.data._id;

        assert.equal(
            result.data.createdBy,
            users["Inventory Officer"]._id.toString()
        );
        assert.equal(result.data.supplierName, "Original sample supplier");
        assert.equal(result.data.unitCostMinor, 10000);
        assert.equal(result.data.status, "OPEN");

        await request("POST", "/", {
            role: "Inventory Officer",
            body,
            expected: 409,
        });

        const part = await Part.findById(fixture.part._id);
        assert.equal(part.availableQuantity, 0);
    });

    await test("Receipt lookup reflects quantities already claimed.", async () => {
        const result = await request(
            "GET",
            `/receipts?orderId=${fixture.order._id}`,
            {
                role: "Manager",
                expected: 200,
            }
        );

        assert.equal(result.data[0].claimableAcceptedQuantity, 0);
    });

    await test("The API preserves conflict responses for invalid workflow transitions.", async () => {
        await request("POST", `/${claimId}/decision`, {
            role: "Manager",
            body: actionBody({
                decision: "APPROVED",
                approvedResolution: "REPLACEMENT",
                returnRequired: false,
            }),
            expected: 409,
        });

        await request("POST", `/${claimId}/submit`, {
            role: "Inventory Officer",
            body: actionBody(),
            expected: 201,
        });

        await request("POST", `/${claimId}/decision`, {
            role: "Manager",
            body: actionBody({
                decision: "APPROVED",
                approvedResolution: "REPLACEMENT",
                returnRequired: false,
            }),
            expected: 409,
        });
    });

    await test("Response and decision endpoints retain their authenticated actors.", async () => {
        await request("POST", `/${claimId}/responses`, {
            role: "Inventory Officer",
            body: actionBody({
                note: "Sample supplier agrees to replace both items.",
            }),
            expected: 201,
        });

        const result = await request(
            "POST",
            `/${claimId}/decision`,
            {
                role: "Manager",
                body: actionBody({
                    decision: "APPROVED",
                    approvedResolution: "REPLACEMENT",
                    returnRequired: false,
                    recordedBy: users["Inventory Officer"]._id.toString(),
                }),
                expected: 201,
            }
        );

        assert.equal(
            result.data.claim.decidedBy,
            users.Manager._id.toString()
        );
    });

    await test("Replacement and closure complete through their authorised endpoints.", async () => {
        await request("POST", `/${claimId}/replacements`, {
            role: "Inventory Officer",
            body: settlementBody(),
            expected: 201,
        });

        await request("POST", `/${claimId}/close`, {
            role: "Manager",
            body: actionBody({
                note: "Replacement complete; defective items remain separately unusable.",
            }),
            expected: 201,
        });

        const result = await request("GET", `/${claimId}`, {
            role: "Manager",
            expected: 200,
        });

        assert.equal(result.data.status, "CLOSED");
        assert.equal(result.data.replacementQuantity, 2);
        assert.equal(result.data.closedBy.fullName, "API Test Manager");

        const part = await Part.findById(fixture.part._id);
        const order = await PurchaseOrder.findById(fixture.order._id);

        assert.equal(part.availableQuantity, 2);
        assert.equal(order.acceptedQuantity, 2);
    });

    await test("Claim lists and both history types return their records.", async () => {
        const list = await request(
            "GET",
            `/?status=CLOSED&orderId=${fixture.order._id}`,
            {
                role: "Inventory Officer",
                expected: 200,
            }
        );

        assert.equal(list.pagination.total, 1);
        assert.equal(list.data[0]._id, claimId);

        const events = await request(
            "GET",
            `/${claimId}/history?type=events`,
            { role: "Manager", expected: 200 }
        );

        assert.equal(events.pagination.total, 4);

        const settlements = await request(
            "GET",
            `/${claimId}/history?type=settlements`,
            { role: "Manager", expected: 200 }
        );

        assert.equal(settlements.pagination.total, 1);
        assert.equal(settlements.data[0].type, "REPLACEMENT");
        assert.equal(
            settlements.data[0].recordedBy.fullName,
            "API Test Inventory Officer"
        );
    });

    await test("Invalid filters, pagination and missing claims return expected errors.", async () => {
        const routes = [
            ["/?status=INVALID", 400],
            ["/?limit=0", 400],
            ["/?page=-1", 400],
            ["/?limit=101", 400],
            [`/${claimId}/history?type=INVALID`, 400],
            [`/${new mongoose.Types.ObjectId()}`, 404],
        ];

        for (const [route, expected] of routes) {
            await request("GET", route, {
                role: "Manager",
                expected,
            });
        }
    });

    await test("An arrival-damage credit completes through the Manager endpoint.", async () => {
        const creditFixture = await createFixture(true);

        const created = await request("POST", "/", {
            role: "Inventory Officer",
            body: claimBody(creditFixture, {
                requestedResolution: "CREDIT",
            }),
            expected: 201,
        });

        const id = created.data._id;

        await request("POST", `/${id}/submit`, {
            role: "Inventory Officer",
            body: actionBody(),
            expected: 201,
        });

        await request("POST", `/${id}/responses`, {
            role: "Inventory Officer",
            body: actionBody({
                note: "Sample supplier grants credit without a return.",
            }),
            expected: 201,
        });

        await request("POST", `/${id}/decision`, {
            role: "Manager",
            body: actionBody({
                decision: "APPROVED",
                approvedResolution: "CREDIT",
                returnRequired: false,
            }),
            expected: 201,
        });

        await request("POST", `/${id}/credits`, {
            role: "Manager",
            body: settlementBody({ amountMinor: 20000 }),
            expected: 201,
        });

        await request("POST", `/${id}/close`, {
            role: "Manager",
            body: actionBody(),
            expected: 201,
        });

        const order = await PurchaseOrder.findById(
            creditFixture.order._id
        );

        const part = await Part.findById(creditFixture.part._id);

        assert.equal(order.cancelledQuantity, 2);
        assert.equal(order.acceptedQuantity, 0);
        assert.equal(part.availableQuantity, 0);
    });
};

const main = async () => {
    if (process.env.NODE_ENV !== "development") {
        throw new Error("Run this test only in development.");
    }

    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is missing.");
    }

    assert.ok(Buffer.byteLength(databaseName, "utf8") < 38);

    // This process uses its own temporary signing secret.
    process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");

    try {
        await mongoose.connect(process.env.MONGO_URI, {
            dbName: databaseName,
            serverSelectionTimeoutMS: 15000,
        });

        assert.equal(mongoose.connection.name, databaseName);

        await Promise.all([
            User.init(),
            Part.init(),
            PurchaseOrder.init(),
            PurchaseReceipt.init(),
            PurchaseCancellation.init(),
            StockMovement.init(),
            SupplierClaim.init(),
            SupplierClaimEvent.init(),
            Settlement.init(),
        ]);

        await createAccounts();

        const app = require("../src/app");

        server = await new Promise((resolve, reject) => {
            const instance = app.listen(0, "127.0.0.1", () => {
                resolve(instance);
            });

            instance.once("error", reject);
        });

        baseUrl =
            `http://127.0.0.1:${server.address().port}/api/supplier-claims`;

        await runTests();

        console.log(`All ${passed} supplier claim API tests passed.`);
    } finally {
        try {
            if (server) {
                await new Promise((resolve, reject) => {
                    server.close((error) => {
                        if (error) {
                            reject(error);
                        } else {
                            resolve();
                        }
                    });
                });
            }
        } finally {
            try {
                if (
                    mongoose.connection.readyState === 1 &&
                    mongoose.connection.name === databaseName &&
                    databaseName.startsWith("f11api_")
                ) {
                    await mongoose.connection.dropDatabase();
                    console.log("Temporary test database removed.");
                }
            } finally {
                await mongoose.disconnect();
            }
        }
    }
};

main().catch((error) => {
    console.error(
        "Supplier claim API tests failed:",
        error.name === "AssertionError"
            ? error.message
            : `${error.name}. Check the test code and database access.`
    );

    process.exitCode = 1;
});