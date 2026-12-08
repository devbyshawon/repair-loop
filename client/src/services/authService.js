import axios from "axios";

const API = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    headers: {
        "Content-Type": "application/json",
    },
});

export const registerCustomer = async (formData) => {
    const response = await API.post(
        "/auth/register",
        formData
    );

    return response.data;
};

export const googleRegister = async (credential, acceptedTerms) => {
    const response = await API.post("/auth/google", {
        credential,
        acceptedTerms,
    });

    return response.data;
};

export default API;