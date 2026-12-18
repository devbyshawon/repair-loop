import axios from "axios";
import { getSession } from "../utils/authSession";

const API = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    headers: {
        "Content-Type": "application/json",
    },
});

API.interceptors.request.use(
    (config) => {
        const session = getSession();
        if (session?.token) {
            config.headers.Authorization = `Bearer ${session.token}`;
        }

        return config;
    },
    (error) => Promise.reject(error)
);

export const registerCustomer = async (formData) => {
    const response = await API.post(
        "/auth/register",
        formData
    );

    return response.data;
};

export const googleRegister = async (code, acceptedTerms) => {
    const response = await API.post(
        "/auth/google",
        {
            code,
            acceptedTerms,
        },
        {
            headers: {
                "X-Requested-With": "XmlHttpRequest",
            },
        }
    );

    return response.data;
};

export const loginCustomer = async (formData) => {
    const response = await API.post("/auth/login", formData);
    return response.data;
};

export const loginWithGoogle = async (code) => {
    const response = await API.post(
        "/auth/google-login",
        { code },
        {
            headers: {
                "X-Requested-With": "XmlHttpRequest",
            },
        }
    );

    return response.data;
};

export const verifyEmail = async (token) => {
    const response = await API.post("/auth/verify-email", { token });
    return response.data;
};

export const resendVerificationEmail = async (email) => {
    const response = await API.post("/auth/resend-verification", { email });
    return response.data;
};

export const forgotPassword = async (email) => {
    const response = await API.post("/auth/forgot-password", {
        email,
    });

    return response.data;
};

export const resendPasswordResetLink = async (email) => {
    const response = await API.post("/auth/resend-reset-link", {
        email,
    });

    return response.data;
};

export const validateResetToken = async (token) => {
    const response = await API.post("/auth/validate-reset-token", {
        token,
    });

    return response.data;
};

export const resetPassword = async (
    token,
    newPassword,
    confirmPassword
) => {
    const response = await API.post("/auth/reset-password", {
        token,
        newPassword,
        confirmPassword,
    });

    return response.data;
};

export default API;

export const supplierAPI = {
    createRequirement: (payload) =>
        API.post("/suppliers", payload),

    getRequirement: (id) =>
        API.get(`/suppliers/${id}`),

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