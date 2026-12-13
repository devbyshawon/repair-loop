import API from "./authService";

export const getInvoices = async () => {
    const response = await API.get("/invoices");
    return response.data;
};

export const getInvoiceById = async (invoiceId) => {
    const response = await API.get(`/invoices/${invoiceId}`);
    return response.data;
};

export const formatBDT = (paisa = 0) => {
    return new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 2,
    }).format(Number(paisa) / 100);
};

export const formatInvoiceDate = (date) => {
    if (!date) return "Not specified";

    return new Intl.DateTimeFormat("en-BD", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    }).format(new Date(date));
};

export const createInvoice = async (repairCaseId, quotationVersion) => {
    const payload = { repairCaseId };

    if (quotationVersion !== "") {
        payload.quotationVersion = Number(quotationVersion);
    }

    const response = await API.post("/invoices", payload);
    return response.data;
};

export const addInvoiceAdjustment = async (invoiceId, adjustmentType, amount, reason) => {
    const response = await API.patch(
        `/invoices/${invoiceId}/adjustments`,
        {
            adjustmentType,
            amount: Number(amount),
            reason,
        }
    );

    return response.data;
};