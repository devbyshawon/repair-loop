import API from "./authService";

export const supplierAPI = {
    getRequirements: () =>
        API.get("/suppliers"),

    createRequirement: (payload) =>
        API.post("/suppliers", payload),

    getRequirement: (id) =>
        API.get(`/suppliers/${id}`),

    linkPart: (id, payload) =>
        API.patch(`/suppliers/${id}/part`, payload),

    getInventoryParts: (params) =>
        API.get("/inventory", { params }),

    createOffer: (id, payload) =>
        API.post(`/suppliers/${id}/offers`, payload),

    getOffers: (id) =>
        API.get(`/suppliers/${id}/offers`),

    compareOffers: (id) =>
        API.get(`/suppliers/${id}/comparison`),

    selectOffer: (id, payload) =>
        API.patch(`/suppliers/${id}/selection`, payload),

    getSelection: (id) =>
        API.get(`/suppliers/${id}/selection`),
};