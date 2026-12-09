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


// =========================================
// AUTH-03: EMAIL VERIFICATION
// =========================================

export const verifyEmail = async (token) => {
    const response = await API.post("/auth/verify-email", { token });
    return response.data;
};

export const resendVerificationEmail = async (email) => {
    const response = await API.post("/auth/resend-verification", { email });
    return response.data;
};

export const changeVerificationEmail = async (email, newEmail, password) => {
    const response = await API.post("/auth/change-verification-email", {
        email,
        newEmail,
        password,
    });

    return response.data;
};


// =========================================
// AUTH-04: PASSWORD RECOVERY
// =========================================
export const forgotPassword = async (email) => {
    const response = await API.post("/auth/forgot-password", {
        email,
    });

    return response.data;
};

export const resendPasswordResetLink = async (email) => {
    const response = await API.post("/auth/resend-password-reset", {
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