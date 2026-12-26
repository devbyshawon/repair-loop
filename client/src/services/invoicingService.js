import API from "./authService";

export const parseBdtToPaisa = (value) => {
    const raw = String(value ?? "").trim();

    if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
        return null;
    }

    const [whole, fraction = ""] = raw.split(".");
    const paisa = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

    return Number.isSafeInteger(paisa) ? paisa : null;
};

export const formatBDT = (paisa = 0) => {
    const numeric = Number(paisa);
    const safeAmount = Number.isFinite(numeric) ? numeric / 100 : 0;

    return new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 2,
    }).format(safeAmount);
};

export const formatInvoiceDate = (date) => {
    if (!date) return "Not specified";

    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return "Not specified";

    return new Intl.DateTimeFormat("en-BD", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    }).format(parsed);
};

export const getInvoices = async () => {
    const response = await API.get("/invoices");
    return response.data;
};

export const getInvoiceById = async (invoiceId) => {
    const response = await API.get(`/invoices/${encodeURIComponent(invoiceId)}`);
    return response.data;
};

export const createInvoice = async (repairCaseId, quotationVersion) => {
    const payload = { repairCaseId };

    if (
        quotationVersion !== "" &&
        quotationVersion !== undefined &&
        quotationVersion !== null
    ) {
        payload.quotationVersion = Number(quotationVersion);
    }

    const response = await API.post("/invoices", payload);
    return response.data;
};

export const addInvoiceAdjustment = async (
    invoiceId,
    adjustmentType,
    amount,
    reason
) => {
    const response = await API.patch(
        `/invoices/${encodeURIComponent(invoiceId)}/adjustments`,
        {
            adjustmentType,
            amount: Number(amount),
            reason,
        }
    );

    return response.data;
};