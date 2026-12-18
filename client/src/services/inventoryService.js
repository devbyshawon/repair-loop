import API from "./authService";

export const createInventoryService = (token) => {
    const config = {
        headers: {
            Authorization: `Bearer ${token}`,
        },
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

    const patch = async (url, body) => {
        const response = await API.patch(url, body, config);
        return response.data;
    };

    return {
        getSession: () => get("/inventory/session"),

        listParts: (params) =>
            get("/inventory", params),

        getPart: (id) =>
            get(`/inventory/${id}`),

        createPart: (body) =>
            post("/inventory", body),

        updatePart: (id, body) =>
            patch(`/inventory/${id}`, body),

        getStockHistory: (id, params) =>
            get(`/inventory/${id}/history`, params),

        recordDamage: (id, body) =>
            post(`/inventory/${id}/damage`, body),

        requestAdjustment: (id, body) =>
            post(`/inventory/${id}/adjustments`, body),

        listAdjustments: (params) =>
            get("/inventory/adjustments", params),

        reviewAdjustment: (id, body) =>
            patch(`/inventory/adjustments/${id}/review`, body),
    };
};