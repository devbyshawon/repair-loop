export const formatPurchaseMoney = (minorAmount) => {
    if (!Number.isSafeInteger(minorAmount)) {
        return "—";
    }

    return new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(minorAmount / 100);
};

export const formatPurchaseDate = (value) => {
    if (!value) {
        return "—";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Dhaka",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
};

export const purchaseStatusLabel = (value) => {
    if (!value) {
        return "—";
    }

    return value
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/\b\w/g, (character) => character.toUpperCase());
};

export const purchaseErrorMessage = (error) => {
    if (error.response?.status === 401) {
        return "Your session has expired. Please log in again.";
    }

    return (
        error.response?.data?.message ||
        "The server could not be reached. Refresh the order list before retrying."
    );
};

export const purchaseButtonStyle = {
    backgroundColor: "#45142A",
    "&:hover": {
        backgroundColor: "#62203D",
    },
};