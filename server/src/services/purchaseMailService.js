const { getOrderTotals } = require("./purchaseOrderService");

const mailError = (message, statusCode = 503) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const validEmail = (value) =>
    typeof value === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const getPurchaseMailConfig = () => {
    const apiKey = process.env.SENDGRID_API_KEY?.trim();
    const from = process.env.PURCHASE_EMAIL_FROM?.trim();
    const to = process.env.PURCHASE_TEST_EMAIL?.trim();

    if (!apiKey || !validEmail(from) || !validEmail(to)) {
        throw mailError(
            "Configure SENDGRID_API_KEY, PURCHASE_EMAIL_FROM, and PURCHASE_TEST_EMAIL."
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
        `Unit cost (BDT): ${formatMoney(order.selectedOffer.unitCostMinor)}`,
        `Subtotal (BDT): ${formatMoney(totals.subtotalMinor)}`,
        `Delivery charge (BDT): ${formatMoney(totals.deliveryChargeMinor)}`,
        `Total (BDT): ${formatMoney(totals.totalMinor)}`,
        `Expected delivery: ${new Date(
            order.selectedOffer.expectedDeliveryDate
        ).toISOString().slice(0, 10)}`,
        `Warranty: ${order.selectedOffer.warrantyTerms}`,
        "",
        "No actual supplier order or delivery is requested.",
    ].join("\n");

    try {
        const response = await fetch(
            "https://api.sendgrid.com/v3/mail/send",
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${config.apiKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    personalizations: [
                        {
                            to: [{ email: config.to }],
                            custom_args: {
                                purchase_order_id: order._id.toString(),
                                purchase_email_attempt_id:
                                    attemptId.toString(),
                            },
                        },
                    ],
                    from: {
                        email: config.from,
                        name: "RepairLoop",
                    },
                    subject: `Demo purchase order ${order.orderNumber}`,
                    content: [
                        {
                            type: "text/plain",
                            value: text,
                        },
                    ],
                }),
                signal: AbortSignal.timeout(20000),
                redirect: "error",
            }
        );

        const httpStatus = response.status;
        const providerMessageId =
            response.headers.get("x-message-id") || "";

        // The response body is not needed for our sending result.
        if (response.body) {
            await response.body.cancel().catch(() => {});
        }

        if (httpStatus === 202) {
            return {
                status: "SENT",
                httpStatus,
                providerMessageId,
                message: "SendGrid accepted the email request.",
            };
        }

        if (httpStatus >= 400 && httpStatus < 500) {
            return {
                status: "FAILED",
                httpStatus,
                providerMessageId,
                message: `SendGrid rejected the request with HTTP ${httpStatus}.`,
            };
        }

        return {
            status: "UNKNOWN",
            httpStatus,
            providerMessageId,
            message:
                "The sending outcome is uncertain. Check SendGrid activity before another attempt.",
        };
    } catch {
        return {
            status: "UNKNOWN",
            httpStatus: null,
            providerMessageId: "",
            message:
                "No confirmed response was received. Check SendGrid activity before another attempt.",
        };
    }
};

module.exports = {
    getPurchaseMailConfig,
    sendPurchaseOrderEmail,
};