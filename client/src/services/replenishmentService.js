import API from "./authService";

export const createReplenishmentService = (token) => {
    const config = {
        headers: {
            Authorization: `Bearer ${token}`,
        },
        timeout: 30000,
    };

    const base = "/replenishment-plans";

    const get = async (path, params = {}) => {
        const response = await API.get(`${base}${path}`, {
            ...config,
            params,
        });

        return response.data;
    };

    const post = async (path, body) => {
        const response = await API.post(
            `${base}${path}`,
            body,
            config
        );

        return response.data;
    };

    const patch = async (path, body) => {
        const response = await API.patch(
            `${base}${path}`,
            body,
            config
        );

        return response.data;
    };

    return {
        getSession: () => get("/session"),

        listParts: (params) => get("/parts", params),

        getOffers: () => get("/offers"),

        getSuggestions: (items) =>
            post("/suggestions", { items }),

        listPlans: (params) => get("", params),

        getPlan: (id) => get(`/${id}`),

        createPlan: (body) => post("", body),

        reviewPlan: (id, body) =>
            patch(`/${id}/review`, body),

        getPurchasing: (id) =>
            get(`/${id}/purchasing`),

        createOrder: (planId, itemId, body) =>
            post(`/${planId}/items/${itemId}/orders`, body),
    };
};