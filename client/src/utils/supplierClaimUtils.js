export const claimButtonStyle = {
    backgroundColor: "#45142A",
    "&:hover": {
        backgroundColor: "#321020",
    },
};

export const claimErrorMessage = (error) =>
    error.response?.data?.message ||
    "The request could not be completed. Check your connection and refresh.";

export const claimOutcomeUncertain = (error) =>
    !error.response ||
    error.response.status >= 500 ||
    error.response.status === 409;

export const claimLabel = (value) => {
    const labels = {
        OPEN: "Open",
        SUBMITTED: "Submitted",
        APPROVED: "Approved",
        REJECTED: "Rejected",
        CLOSED: "Closed",
        ACCEPTED_STOCK: "Found defective after acceptance",
        DAMAGED_ON_ARRIVAL: "Damaged on arrival",
        REPLACEMENT: "Replacement",
        CREDIT: "Supplier credit",
        RETURN: "Return",
        SUPPLIER_RESPONSE: "Supplier response",
        DECISION: "Decision",
    };

    return labels[value] || value || "-";
};

export const formatClaimDate = (value) => {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Dhaka",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
};

export const formatClaimMoney = (minor) =>
    new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
    }).format((minor || 0) / 100);

// Used by order/receipt selectors so later pages remain accessible.
export const loadAllClaimPages = async (
    fetchPage,
    recordsField = "data"
) => {
    const first = await fetchPage(1);
    const records = [...(first[recordsField] || [])];
    const pages = first.pagination?.pages || 0;

    for (let page = 2; page <= pages; page += 1) {
        const result = await fetchPage(page);
        records.push(...(result[recordsField] || []));
    }

    return { records, first };
};