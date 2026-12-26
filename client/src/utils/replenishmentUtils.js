export const replenishmentButtonStyle = {
    bgcolor: "#45142A",
    "&:hover": {
        bgcolor: "#321020",
    },
};

export const replenishmentError = (error) =>
    error.response?.data?.message ||
    "The request could not be completed. Please check your connection.";

export const replenishmentOutcomeUncertain = (error) =>
    !error.response ||
    error.response.status >= 500 ||
    error.response.status === 409;

export const formatReplenishmentDate = (value) => {
    if (!value) {
        return "-";
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Dhaka",
    }).format(date);
};

export const parseReplenishmentQuantity = (value) => {
    const text = String(value).trim();

    if (!/^\d+$/.test(text)) {
        return null;
    }

    const number = Number(text);

    return Number.isSafeInteger(number) ? number : null;
};

export const loadReplenishmentParts = async (api) => {
    const parts = [];
    let page = 1;

    while (true) {
        const result = await api.listParts({
            page,
            limit: 100,
        });

        if (
            !Array.isArray(result.data) ||
            !Number.isSafeInteger(result.pagination?.pages) ||
            result.pagination.pages < 0
        ) {
            throw new Error("Invalid inventory response.");
        }

        parts.push(...result.data);

        if (page >= result.pagination.pages) {
            return parts;
        }

        page += 1;
    }
};