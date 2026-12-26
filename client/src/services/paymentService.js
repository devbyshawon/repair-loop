import API from "./authService";

export const initiatePayment = async (invoiceId, amount, paymentType) => {
    const response = await API.post("/payments/initiate", {
        invoiceId,
        amount: Number(amount),
        paymentType,
    });

    return response.data;
};

export const getPayments = async (invoiceId, page = 1, limit = 10) => {
    const params = { page, limit };

    if (invoiceId) {
        params.invoiceId = invoiceId;
    }

    const response = await API.get("/payments", { params });
    return response.data;
};

export const getPaymentById = async (paymentId) => {
    const response = await API.get(`/payments/${encodeURIComponent(paymentId)}`);
    return response.data;
};

export const recordManualPayment = async (
    invoiceId,
    amount,
    paymentMethod,
    paymentType
) => {
    const response = await API.post("/payments/manual", {
        invoiceId,
        amount: Number(amount),
        paymentMethod,
        paymentType,
    });

    return response.data;
};

export const approveHeldPayment = async (paymentId) => {
    const response = await API.patch(
        `/payments/${encodeURIComponent(paymentId)}/approve-held`
    );

    return response.data;
};