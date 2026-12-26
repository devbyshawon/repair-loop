
const { randomBytes } = require("crypto");
const mongoose = require("mongoose");

const Invoice = require("../models/Invoice");
const Payment = require("../models/Payment");

const { bdtToPaisa, } = require("../utils/invoiceUtils");

const { initiateSSLCommerzSession, validateSSLCommerzTransaction,
    querySSLCommerzTransactions, } = require("../services/sslcommerzService");

const initiatePayment = async (req, res, next) => {
    let payment;
    try {
        const { invoiceId, amount, paymentType } = req.body;
        if (!invoiceId || !mongoose.Types.ObjectId.isValid(invoiceId)) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid invoice ID.",
            });
        }

        let amountPaisa;
        try {
            amountPaisa = bdtToPaisa(amount);
        } catch {
            return res.status(400).json({
                success: false,
                message: "Provide a valid payment amount in BDT with up to two decimal places.",
            });
        }

        if (amountPaisa < 1000) {
            return res.status(400).json({
                success: false,
                message: "The minimum online payment amount is BDT 10.00.",
            });
        }

        if (!["Deposit", "Partial", "Full"].includes(paymentType)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment type.",
            });
        }

        const invoice = await Invoice.findOne({
            _id: invoiceId,
            customer: req.user._id,
        });

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: "Invoice not found.",
            });
        }

        if (
            invoice.status === "Void" ||
            invoice.outstandingAmountPaisa <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "This invoice does not require payment.",
            });
        }

        if (amountPaisa > invoice.outstandingAmountPaisa) {
            return res.status(400).json({
                success: false,
                message: "Payment cannot exceed the outstanding balance.",
            });
        }

        if (
            paymentType === "Full" &&
            amountPaisa !== invoice.outstandingAmountPaisa
        ) {
            return res.status(400).json({
                success: false,
                message: "Full payment must settle the entire outstanding balance.",
            });
        }

        if (
            paymentType !== "Full" &&
            amountPaisa >= invoice.outstandingAmountPaisa
        ) {
            return res.status(400).json({
                success: false,
                message: "Use Full payment when paying the entire outstanding balance.",
            });
        }

        const transactionId = `RL${randomBytes(12).toString("hex")}`;

        payment = await Payment.create({
            invoice: invoice._id,
            customer: req.user._id,
            amountPaisa,
            paymentMethod: "SSLCOMMERZ",
            paymentType,
            transactionId,
            status: "Pending",
            currency: "BDT",
        });

        const gatewaySession = await initiateSSLCommerzSession({
            transactionId,
            amount: amountPaisa / 100,
            customer: req.user,
        });

        payment.gatewaySessionKey = gatewaySession.sessionKey;
        payment.status = "Initiated";

        await payment.save();

        return res.status(201).json({
            success: true,
            message: "Payment session created successfully.",
            payment: {
                id: payment._id,
                transactionId: payment.transactionId,
                amountBdt: amountPaisa / 100,
                amountPaisa: payment.amountPaisa,
                currency: payment.currency,
                status: payment.status,
            },
            gatewayPageURL: gatewaySession.gatewayPageURL,
        });
    } catch (error) {
        if (payment) {
            await Payment.updateOne(
                {
                    _id: payment._id,
                    status: "Pending",
                },
                {
                    $set: { status: "Failed" },
                }
            ).catch(() => {});
        }

        next(error);
    }
};

const getGatewayAmountInPaisa = (value) => {
    const amount = String(value ?? "");
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
        return null;
    }

    const [whole, fraction = ""] = amount.split(".");
    const paisa =
        Number(whole) * 100 +
        Number(fraction.padEnd(2, "0"));

    return Number.isSafeInteger(paisa) ? paisa : null;
};

const getGatewayAuditData = (data) => ({
    status: data.status,
    tran_id: data.tran_id,
    val_id: data.val_id,
    amount: data.amount,
    currency_type: data.currency_type,
    bank_tran_id: data.bank_tran_id,
    risk_level: data.risk_level,
    risk_title: data.risk_title,
});

const reconcileVerifiedPayment = async (validation) => {
    if (!["VALID", "VALIDATED"].includes(validation.status)) {
        throw new Error(
            "SSLCOMMERZ did not verify a successful transaction."
        );
    }

    if (!validation.tran_id || !validation.val_id) {
        throw new Error("Gateway validation response is incomplete.");
    }

    const payment = await Payment.findOne({
        transactionId: validation.tran_id,
    });

    if (!payment) {
        throw new Error("No matching local payment was found.");
    }

    const verifiedAmount = getGatewayAmountInPaisa(validation.amount);

    if (
        verifiedAmount === null ||
        verifiedAmount !== payment.amountPaisa
    ) {
        throw new Error("Verified payment amount does not match.");
    }

    if (validation.currency_type !== "BDT") {
        throw new Error("Verified payment currency is not BDT.");
    }

    const auditData = getGatewayAuditData(validation);
    const isHighRisk = String(validation.risk_level) === "1";

    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            const currentPayment = await Payment.findById(payment._id)
                .session(session);

            if (!currentPayment) {
                throw new Error("Payment record no longer exists.");
            }

            // Repeated callbacks must never credit the invoice twice.
            if (currentPayment.status === "Success") {
                result = {
                    status: "Success",
                    message: "Payment was already reconciled.",
                };
                return;
            }

            if (
                !["Pending", "Initiated", "On Hold"].includes(
                    currentPayment.status
                )
            ) {
                throw new Error(
                    `Cannot reconcile a payment with status ${currentPayment.status}.`
                );
            }

            // High-risk transactions are held for manual review.
            if (isHighRisk) {
                currentPayment.status = "On Hold";
                currentPayment.gatewayValidationId = validation.val_id;
                currentPayment.gatewayTransactionId =
                    validation.bank_tran_id || null;
                currentPayment.gatewayResponse = auditData;
                currentPayment.verifiedAt = new Date();

                await currentPayment.save({ session });

                result = {
                    status: "On Hold",
                    message: "Payment is verified but held for manual review.",
                };

                return;
            }

            const invoice = await Invoice.findById(
                currentPayment.invoice
            ).session(session);

            if (!invoice) {
                throw new Error("Associated invoice was not found.");
            }

            if (invoice.status === "Void") {
                throw new Error(
                    "Cannot reconcile payment against a void invoice."
                );
            }

            if (
                invoice.outstandingAmountPaisa <
                currentPayment.amountPaisa
            ) {
                throw new Error(
                    "Payment exceeds the invoice's remaining outstanding balance."
                );
            }

            invoice.paidAmountPaisa += currentPayment.amountPaisa;
            invoice.outstandingAmountPaisa =
                invoice.totalAmountPaisa - invoice.paidAmountPaisa;

            invoice.status =
                invoice.outstandingAmountPaisa === 0
                    ? "Paid"
                    : "Partially Paid";

            currentPayment.status = "Success";
            currentPayment.gatewayValidationId = validation.val_id;
            currentPayment.gatewayTransactionId =
                validation.bank_tran_id || null;
            currentPayment.gatewayResponse = auditData;
            currentPayment.verifiedAt = new Date();
            currentPayment.paidAt = new Date();

            await invoice.save({ session });
            await currentPayment.save({ session });

            result = {
                status: "Success",
                message: "Payment successfully reconciled.",
            };
        });

        return result;
    } finally {
        await session.endSession();
    }
};


const respondToGatewayCallback = (req, res,
    {statusCode = 200, success = true, status, message, paymentId, } = {}) => {
    const isIPN = req.originalUrl
        ?.split("?")[0]
        .endsWith("/ipn");

    if (isIPN) {
        return res.status(statusCode).json({
            success,
            ...(status && { status }),
            ...(message && { message }),
        });
    }

    const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
    const resultUrl = new URL("/payment/result", clientUrl);

    if (paymentId) {
        resultUrl.searchParams.set("paymentId", String(paymentId));
    }

    return res.redirect(303, resultUrl.toString());
};


const handleSuccessfulGatewayCallback = async (req, res) => {
    try {
        const valId = req.body?.val_id;

        if (!valId) {
            return respondToGatewayCallback(req, res, {
                statusCode: 400,
                success: false,
                message: "Missing gateway validation ID.",
            });
        }

        const validation = await validateSSLCommerzTransaction(valId);
        if (String(validation.val_id) !== String(valId)) {
            throw new Error("Gateway validation ID does not match.");
        }

        const result = await reconcileVerifiedPayment(validation);

        const payment = await Payment.findOne({
            transactionId: validation.tran_id,
        }).select("_id");

        return respondToGatewayCallback(req, res, {
            statusCode: 200,
            success: true,
            status: result.status,
            message: result.message,
            paymentId: payment?._id,
        });
    } catch (error) {
        console.error(
            "SSLCOMMERZ success callback error:",
            error.message
        );

        const payment = req.body?.tran_id
            ? await Payment.findOne({
                transactionId: req.body.tran_id,
            }).select("_id").catch(() => null)
            : null;

        return respondToGatewayCallback(req, res, {
            statusCode: 400,
            success: false,
            message: error.message,
            paymentId: payment?._id,
        });
    }
};


const handleUnsuccessfulGatewayCallback = async (req, res) => {
    let payment = null;
    try {
        const transactionId = req.body?.tran_id;
        if (!transactionId) {
            return respondToGatewayCallback(req, res, {
                statusCode: 400,
                success: false,
                message: "Missing merchant transaction ID.",
            });
        }

        payment = await Payment.findOne({ transactionId });
        if (!payment) {
            return respondToGatewayCallback(req, res, {
                statusCode: 404,
                success: false,
                message: "Payment record not found.",
            });
        }

        if (["Success", "On Hold"].includes(payment.status)) {
            return respondToGatewayCallback(req, res, {
                status: payment.status,
                message: "Payment was already processed.",
                paymentId: payment._id,
            });
        }

        const gatewayResult = await querySSLCommerzTransactions(payment.transactionId);
        const transactions = Array.isArray(gatewayResult.element)
            ? gatewayResult.element
            : [];

        const matchingTransactions = transactions.filter(
            (item) => item.tran_id === payment.transactionId
        );

        if (matchingTransactions.length === 0) {
            return respondToGatewayCallback(req, res, {
                statusCode: 404,
                success: false,
                message: "No matching transaction found at SSLCOMMERZ.",
                paymentId: payment._id,
            });
        }

        const verifiedTransaction =
            matchingTransactions.find(
                (item) => ["VALID", "VALIDATED"].includes(item.status)
            ) || matchingTransactions[0];

        if (["VALID", "VALIDATED"].includes(verifiedTransaction.status)) {
            if (!verifiedTransaction.val_id) {
                throw new Error(
                    "Successful gateway transaction is missing its validation ID."
                );
            }

            const validation = await validateSSLCommerzTransaction(
                verifiedTransaction.val_id
            );

            if (
                String(validation.val_id) !==
                String(verifiedTransaction.val_id)
            ) {
                throw new Error("Gateway validation ID does not match.");
            }

            const result = await reconcileVerifiedPayment(validation);

            return respondToGatewayCallback(req, res, {
                status: result.status,
                message: result.message,
                paymentId: payment._id,
            });
        }

        let newStatus;
        if (verifiedTransaction.status === "FAILED") {
            newStatus = "Failed";
        } else if (verifiedTransaction.status === "CANCELLED") {
            newStatus = "Cancelled";
        } else {
            return respondToGatewayCallback(req, res, {
                status: payment.status,
                message: "Gateway has not confirmed a final payment status.",
                paymentId: payment._id,
            });
        }

        // Do not overwrite a concurrent successful reconciliation.
        const updatedPayment = await Payment.findOneAndUpdate(
            {
                _id: payment._id,
                status: { $in: ["Pending", "Initiated"] },
            },
            {
                $set: {
                    status: newStatus,
                    gatewayResponse: getGatewayAuditData(
                        verifiedTransaction
                    ),
                },
            },
            { returnDocument: "after" }
        );

        if (!updatedPayment) {
            const latestPayment = await Payment.findById(payment._id);

            return respondToGatewayCallback(req, res, {
                status: latestPayment?.status || payment.status,
                message: "Payment status was already updated.",
                paymentId: payment._id,
            });
        }

        return respondToGatewayCallback(req, res, {
            status: newStatus,
            message: "Gateway failure/cancellation verified.",
            paymentId: updatedPayment._id,
        });
    } catch (error) {
        console.error(
            "SSLCOMMERZ unsuccessful callback error:",
            error.message
        );

        return respondToGatewayCallback(req, res, {
            statusCode: 400,
            success: false,
            message: error.message,
            paymentId: payment?._id,
        });
    }
};

const handleSSLCommerzIPN = async (req, res) => {
    const gatewayStatus = String(
        req.body?.status || ""
    ).toUpperCase();

    if (["VALID", "VALIDATED"].includes(gatewayStatus)) {
        return handleSuccessfulGatewayCallback(req, res);
    }

    return handleUnsuccessfulGatewayCallback(req, res);
};

const getPayments = async (req, res, next) => {
    try {
        const filter = {};

        if (req.user.role === "Customer") {
            filter.customer = req.user._id;
        }

        if (req.query.invoiceId) {
            if (!mongoose.Types.ObjectId.isValid(req.query.invoiceId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid invoice ID.",
                });
            }

            filter.invoice = req.query.invoiceId;
        }

        const page = Math.max(
            1,
            Number.parseInt(req.query.page, 10) || 1
        );

        const limit = Math.min(
            50,
            Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
        );

        const [payments, total] = await Promise.all([
            Payment.find(filter)
                .populate(
                    "invoice",
                    "invoiceNumber totalAmountPaisa paidAmountPaisa outstandingAmountPaisa status"
                )
                .populate("customer", "fullName email")
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            Payment.countDocuments(filter),
        ]);

        const formattedPayments = payments.map((payment) => ({
            ...payment,
            amountBdt: payment.amountPaisa / 100,
        }));

        return res.status(200).json({
            success: true,
            payments: formattedPayments,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        next(error);
    }
};

const getPaymentById = async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment ID.",
            });
        }

        const filter = { _id: req.params.id };

        if (req.user.role === "Customer") {
            filter.customer = req.user._id;
        }

        const payment = await Payment.findOne(filter)
            .populate(
                "invoice",
                "invoiceNumber totalAmountPaisa paidAmountPaisa outstandingAmountPaisa status"
            )
            .populate("customer", "fullName email")
            .lean();

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: "Payment not found.",
            });
        }

        return res.status(200).json({
            success: true,
            payment: {
                ...payment,
                amountBdt: payment.amountPaisa / 100,
            },
        });
    } catch (error) {
        next(error);
    }
};

const recordManualPayment = async (req, res, next) => {
    let session;

    try {
        const {
            invoiceId,
            amount,
            paymentMethod,
            paymentType,
        } = req.body;

        if (
            !invoiceId ||
            !mongoose.Types.ObjectId.isValid(invoiceId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid invoice ID.",
            });
        }

        let amountPaisa;

        try {
            amountPaisa = bdtToPaisa(amount);
        } catch {
            return res.status(400).json({
                success: false,
                message: "Provide a valid positive BDT amount with up to two decimal places.",
            });
        }

        if (amountPaisa <= 0) {
            return res.status(400).json({
                success: false,
                message: "Payment amount must be greater than zero.",
            });
        }

        if (!["Cash", "Bank Transfer"].includes(paymentMethod)) {
            return res.status(400).json({
                success: false,
                message: "Payment method must be Cash or Bank Transfer.",
            });
        }

        if (
            !["Deposit", "Partial", "Full", "Settlement"].includes(
                paymentType
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment type.",
            });
        }

        session = await mongoose.startSession();

        let createdPayment;

        await session.withTransaction(async () => {
            const invoice = await Invoice.findById(invoiceId)
                .session(session);

            if (!invoice) {
                throw new Error("Invoice not found.");
            }

            if (
                invoice.status === "Void" ||
                invoice.outstandingAmountPaisa <= 0
            ) {
                throw new Error(
                    "This invoice does not require payment."
                );
            }

            if (amountPaisa > invoice.outstandingAmountPaisa) {
                throw new Error(
                    "Payment cannot exceed the outstanding balance."
                );
            }

            if (
                ["Full", "Settlement"].includes(paymentType) &&
                amountPaisa !== invoice.outstandingAmountPaisa
            ) {
                throw new Error(
                    "Full or Settlement payment must clear the outstanding balance."
                );
            }

            if (
                ["Deposit", "Partial"].includes(paymentType) &&
                amountPaisa >= invoice.outstandingAmountPaisa
            ) {
                throw new Error(
                    "Use Full or Settlement when paying the entire outstanding balance."
                );
            }

            const transactionId =
                `RL-MAN-${randomBytes(12).toString("hex")}`;

            const paymentRecords = await Payment.create(
                [
                    {
                        invoice: invoice._id,
                        customer: invoice.customer,
                        amountPaisa,
                        paymentMethod,
                        paymentType,
                        transactionId,
                        status: "Success",
                        currency: "BDT",
                        verifiedAt: new Date(),
                        paidAt: new Date(),
                        gatewayResponse: {
                            source: "Manual",
                            recordedBy: req.user._id.toString(),
                        },
                    },
                ],
                { session }
            );

            createdPayment = paymentRecords[0];

            invoice.paidAmountPaisa += amountPaisa;
            invoice.outstandingAmountPaisa =
                invoice.totalAmountPaisa - invoice.paidAmountPaisa;

            invoice.status =
                invoice.outstandingAmountPaisa === 0
                    ? "Paid"
                    : "Partially Paid";

            await invoice.save({ session });
        });

        return res.status(201).json({
            success: true,
            message: "Manual payment recorded successfully.",
            payment: {
                ...createdPayment.toObject(),
                amountBdt: createdPayment.amountPaisa / 100,
            },
        });
    } catch (error) {
        if (
            [
                "Invoice not found.",
                "This invoice does not require payment.",
                "Payment cannot exceed the outstanding balance.",
            ].includes(error.message) ||
            error.message.startsWith("Full or Settlement") ||
            error.message.startsWith("Use Full or Settlement")
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

const approveHeldPayment = async (req, res, next) => {
    let session;

    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment ID.",
            });
        }

        session = await mongoose.startSession();

        let approvedPayment;

        await session.withTransaction(async () => {
            const payment = await Payment.findById(req.params.id)
                .session(session);

            if (!payment) {
                throw new Error("Payment not found.");
            }

            if (payment.status !== "On Hold") {
                throw new Error(
                    "Only payments on hold can be approved."
                );
            }

            const invoice = await Invoice.findById(payment.invoice)
                .session(session);

            if (!invoice) {
                throw new Error(
                    "Associated invoice was not found."
                );
            }

            if (invoice.status === "Void") {
                throw new Error(
                    "Cannot approve payment for a void invoice."
                );
            }

            if (
                invoice.outstandingAmountPaisa <
                payment.amountPaisa
            ) {
                throw new Error(
                    "Payment exceeds the remaining invoice balance. Manual review is required."
                );
            }

            invoice.paidAmountPaisa += payment.amountPaisa;
            invoice.outstandingAmountPaisa =
                invoice.totalAmountPaisa - invoice.paidAmountPaisa;

            invoice.status =
                invoice.outstandingAmountPaisa === 0
                    ? "Paid"
                    : "Partially Paid";

            payment.status = "Success";
            payment.paidAt = new Date();

            payment.gatewayResponse = {
                ...(payment.gatewayResponse || {}),
                manuallyApprovedBy: req.user._id.toString(),
                manuallyApprovedAt: new Date(),
            };

            await invoice.save({ session });
            await payment.save({ session });

            approvedPayment = payment;
        });

        return res.status(200).json({
            success: true,
            message: "Held payment approved and reconciled.",
            payment: {
                ...approvedPayment.toObject(),
                amountBdt: approvedPayment.amountPaisa / 100,
            },
        });
    } catch (error) {
        if (
            [
                "Payment not found.",
                "Only payments on hold can be approved.",
                "Associated invoice was not found.",
                "Cannot approve payment for a void invoice.",
                "Payment exceeds the remaining invoice balance. Manual review is required.",
            ].includes(error.message)
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

module.exports = { initiatePayment, handleSuccessfulGatewayCallback, handleUnsuccessfulGatewayCallback,
    handleSSLCommerzIPN, getPayments, getPaymentById, recordManualPayment, approveHeldPayment,
};
