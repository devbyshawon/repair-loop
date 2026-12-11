const { getOrderTotals } = require("./purchaseOrderService");

const mailError = (message, statusCode = 503) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const validEmail = (value) =>
    typeof value === "string" &&
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);

const getPurchaseMailConfig = () => {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.PURCHASE_EMAIL_FROM?.trim();
    const to = process.env.PURCHASE_TEST_EMAIL?.trim();

    if (!apiKey || !validEmail(from) || !validEmail(to)) {
        throw mailError(
            "Configure RESEND_API_KEY, PURCHASE_EMAIL_FROM, and PURCHASE_TEST_EMAIL."
        );
    }

    return { apiKey, from, to };
};

const formatMoney = (minorUnits) =>
    (minorUnits / 100).toFixed(2);

const sendPurchaseOrderEmail = async ({
    order,
    part,
    attemptId,
    config,
}) => {
    let requestStarted = false;
    let httpStatus = null;

    try {
        const totals = getOrderTotals(order);

        const text = [
            "RepairLoop demonstration purchase order",
            "This message is for a team-controlled test inbox.",
            "",
            `Order: ${order.orderNumber}`,
            `Supplier: ${order.selectedOffer.supplierName}`,
            `Offer source: ${order.selectedOffer.source}`,
            `Offer reference: ${order.selectedOffer.reference}`,
            `Part: ${part.name}`,
            `Part code: ${part.partCode}`,
            `Specification: ${order.selectedOffer.specification}`,
            `Quantity: ${order.orderedQuantity}`,
            `Unit cost (BDT): ${formatMoney(
                order.selectedOffer.unitCostMinor
            )}`,
            `Subtotal (BDT): ${formatMoney(totals.subtotalMinor)}`,
            `Delivery charge (BDT): ${formatMoney(
                totals.deliveryChargeMinor
            )}`,
            `Total (BDT): ${formatMoney(totals.totalMinor)}`,
            `Expected delivery: ${new Date(
                order.selectedOffer.expectedDeliveryDate
            ).toISOString().slice(0, 10)}`,
            `Warranty: ${order.selectedOffer.warrantyTerms}`,
            "",
            `Email attempt: ${attemptId.toString()}`,
            "",
            "No actual supplier order or delivery is requested.",
        ].join("\n");

        const body = JSON.stringify({
            from: `RepairLoop <${config.from}>`,
            to: [config.to],
            subject: `Demo purchase order ${order.orderNumber}`,
            text,
            tags: [
                {
                    name: "purchase_order_id",
                    value: order._id.toString(),
                },
                {
                    name: "purchase_email_attempt_id",
                    value: attemptId.toString(),
                },
            ],
        });

        const headers = {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key":
                `purchase-email/${attemptId.toString()}`,
        };

        const signal = AbortSignal.timeout(20000);

        requestStarted = true;

        const response = await fetch(
            "https://api.resend.com/emails",
            {
                method: "POST",
                headers,
                body,
                signal,
                redirect: "error",
            }
        );

        httpStatus = response.status;

        if (httpStatus === 200) {
            const data = await response.json();

            if (
                typeof data.id === "string" &&
                data.id.trim() &&
                data.id.length <= 500
            ) {
                return {
                    status: "SENT",
                    httpStatus,
                    providerMessageId: data.id,
                    message:
                        "Resend accepted the email request. Inbox delivery is not guaranteed.",
                };
            }

            return {
                status: "UNKNOWN",
                httpStatus,
                providerMessageId: "",
                message:
                    "Resend returned success without a usable email ID. Check Resend activity before another attempt.",
            };
        }

        // Error response bodies are not stored because they may
        // include account details or submitted message content.
        if (response.body) {
            await response.body.cancel().catch(() => {});
        }

        // A timeout response or idempotency conflict may leave
        // the original request's outcome uncertain.
        if (
            httpStatus >= 400 &&
            httpStatus < 500 &&
            ![408, 409].includes(httpStatus)
        ) {
            const hints = {
                400: "Check the email request fields and API key.",
                401: "Check that the Resend API key is active.",
                403:
                    "Check sending permissions, sender verification, and the allowed test recipient.",
                422: "Check the sender and email request fields.",
                429:
                    "The sending rate or quota was exceeded. Check Resend limits before retrying.",
            };

            const hint =
                hints[httpStatus] ||
                "Check the Resend dashboard before retrying.";

            return {
                status: "FAILED",
                httpStatus,
                providerMessageId: "",
                message:
                    `Resend rejected the request with HTTP ${httpStatus}. ${hint}`,
            };
        }

        return {
            status: "UNKNOWN",
            httpStatus,
            providerMessageId: "",
            message:
                "The sending outcome is uncertain. Check Resend activity before another attempt.",
        };
    } catch {
        if (!requestStarted) {
            return {
                status: "FAILED",
                httpStatus: null,
                providerMessageId: "",
                message:
                    "The purchase order email could not be prepared. No email request was sent.",
            };
        }

        return {
            status: "UNKNOWN",
            httpStatus,
            providerMessageId: "",
            message:
                "No complete sending confirmation was received. Check Resend activity before another attempt.",
        };
    }
};

module.exports = {
    getPurchaseMailConfig,
    sendPurchaseOrderEmail,
};