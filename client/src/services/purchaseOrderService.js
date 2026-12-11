import API from "./authService";

export const createPurchaseOrderService = (token) => {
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
        getSession: () => get("/purchase-orders/session"),

        getSelectedOffers: () => get("/purchase-orders/offers"),

        listOrders: (params) =>
            get("/purchase-orders", params),

        getOrder: (id) =>
            get(`/purchase-orders/${id}`),

        createOrder: (body) =>
            post("/purchase-orders", body),

        reviewOrder: (id, body) =>
            patch(`/purchase-orders/${id}/review`, body),

        sendOrderEmail: (id, body) =>
            post(`/purchase-orders/${id}/send`, body),

        resolveOrderEmail: (id, attemptId, body) =>
            post(
                `/purchase-orders/${id}/emails/${attemptId}/resolve`,
                body
            ),

        recordDelivery: (id, body) =>
            post(`/purchase-orders/${id}/receipts`, body),

        cancelQuantity: (id, body) =>
            post(`/purchase-orders/${id}/cancellations`, body),

        getOrderHistory: (id, params) =>
            get(`/purchase-orders/${id}/history`, params),
    };
};