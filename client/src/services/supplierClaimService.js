import API from "./authService";

export const createSupplierClaimService = (token) => {
    const config = {
        headers: {
            Authorization: `Bearer ${token}`,
        },
        timeout: 30000,
    };

    const get = async (url, params = {}) => {
        const response = await API.get(url, {
            ...config,
            params,
        });

        return response.data;
    };

    const post = async (url, body) => {
        const response = await API.post(url, body, config);
        return response.data;
    };

    return {
        getSession: () => get("/supplier-claims/session"),

        listClaims: (params) =>
            get("/supplier-claims", params),

        getClaim: (id) =>
            get(`/supplier-claims/${id}`),

        getHistory: (id, params) =>
            get(`/supplier-claims/${id}/history`, params),

        listOrders: (params) =>
            get("/purchase-orders", params),

        listReceipts: (orderId, params = {}) =>
            get("/supplier-claims/receipts", {
                ...params,
                orderId,
            }),

        createClaim: (body) =>
            post("/supplier-claims", body),

        submitClaim: (id, body) =>
            post(`/supplier-claims/${id}/submit`, body),

        recordResponse: (id, body) =>
            post(`/supplier-claims/${id}/responses`, body),

        decideClaim: (id, body) =>
            post(`/supplier-claims/${id}/decision`, body),

        recordReturn: (id, body) =>
            post(`/supplier-claims/${id}/returns`, body),

        recordReplacement: (id, body) =>
            post(`/supplier-claims/${id}/replacements`, body),

        recordCredit: (id, body) =>
            post(`/supplier-claims/${id}/credits`, body),

        closeClaim: (id, body) =>
            post(`/supplier-claims/${id}/close`, body),
    };
};