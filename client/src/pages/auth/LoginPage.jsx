import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import googleIcon  from "../../assets/icons/google.svg";

import AuthBranding from "../../components/auth/AuthBranding";
import { loginCustomer, loginWithGoogle, } from "../../services/authService";

const PasswordVisibilityIcon = ({ visible }) => {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {visible ? (
                <>
                    <path d="M3 3L21 21" />
                    <path d="M10.58 10.59a2 2 0 0 0 2.83 2.83" />
                    <path d="M9.88 5.09A10.94 10.94 0 0 1 12 4.9c5 0 8.27 4.11 9.5 7.1a11.8 11.8 0 0 1-2.04 3.06" />
                    <path d="M6.61 6.61A12.2 12.2 0 0 0 2.5 12c1.23 2.99 4.5 7.1 9.5 7.1a10.9 10.9 0 0 0 4.02-.76" />
                </>
            ) : (
                <>
                    <path d="M2.5 12s3.27-7.1 9.5-7.1 9.5 7.1 9.5 7.1-3.27 7.1-9.5 7.1S2.5 12 2.5 12Z" />
                    <circle cx="12" cy="12" r="3" />
                </>
            )}
        </svg>
    );
};

const LoginPage = () => {
    const [formData, setFormData] = useState({
        email: "",
        password: "",
    });

    const [rememberMe, setRememberMe] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [errors, setErrors] = useState({});
    const [serverMessage, setServerMessage] = useState("");
    const [messageType, setMessageType] = useState("");
    const [loading, setLoading] = useState(false);

    const navigate = useNavigate();

    const handleChange = (event) => {
        const { name, value } = event.target;
        setFormData((previous) => ({
            ...previous,
            [name]: value,
        }));

        setErrors((previous) => ({
            ...previous,
            [name]: "",
        }));

        setServerMessage("");
    };

    const validateForm = () => {
        const newErrors = {};
        const email = formData.email.trim();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!email) {
            newErrors.email = "Email address is required.";
        } else if (!emailRegex.test(email)) {
            newErrors.email = "Please enter a valid email address.";
        }
        if (!formData.password) {
            newErrors.password = "Password is required.";
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const saveSession = (response) => {
        const { token, user } = response;
        if (!token || !user) {
            throw new Error("Authentication response is incomplete.");
        }

        localStorage.removeItem("repairloopToken");
        localStorage.removeItem("repairloopUser");

        sessionStorage.removeItem("repairloopToken");
        sessionStorage.removeItem("repairloopUser");

        const storage = rememberMe ? localStorage : sessionStorage;

        storage.setItem("repairloopToken", token);
        storage.setItem("repairloopUser", JSON.stringify(user));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setServerMessage("");
        if (!validateForm()) {
            return;
        }
        try {
            setLoading(true);
            const response = await loginCustomer({
                email: formData.email.trim().toLowerCase(),
                password: formData.password,
            });

            saveSession(response);
            setMessageType("success");
            setServerMessage("Login successful. Welcome back!");
            navigate("/customer/dashboard");
        } catch (error) {
            setMessageType("error");
            setServerMessage(
                error.response?.data?.message ||
                error.message ||
                "Unable to log in. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async (codeResponse) => {
        if (codeResponse.error || !codeResponse.code) {
            setMessageType("error");
            setServerMessage("Google authentication failed. Please try again.");
            return;
        }

        try {
            setLoading(true);
            setServerMessage("");

            const response = await loginWithGoogle(codeResponse.code);

            saveSession(response);

            setMessageType("success");
            setServerMessage("Google login successful. Welcome back!");

            navigate("/customer/dashboard");
        } catch (error) {
            setMessageType("error");
            setServerMessage(
                error.response?.data?.message ||
                error.message ||
                "Google login failed. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    const startGoogleLogin = () => {
        if (loading) return;

        if (!window.google?.accounts?.oauth2) {
            setMessageType("error");
            setServerMessage(
                "Google authentication is not loaded. Please refresh."
            );
            return;
        }

        const codeClient = window.google.accounts.oauth2.initCodeClient({
            client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
            scope: "openid email profile",
            ux_mode: "popup",
            select_account: true,
            callback: handleGoogleLogin,

            error_callback: (error) => {
                setMessageType("error");
                setServerMessage(
                    error.type === "popup_closed"
                        ? "Google login was cancelled."
                        : "Unable to open Google login. Please try again."
                );
            },
        });

        codeClient.requestCode();
    };

    return (
        <div className="auth-page">
            {/* Left branding panel */}
            <AuthBranding
                title={<>Welcome<br />Back!</>}
                description={
                    <>
                        Sign in to your RepairLoop account <br />
                        and continue managing your repair <br /> 
                        services with ease.
                    </>
                }
                footer="Your repair journey starts here."
            />

            {/* Right login area */}
            <main className="auth-main">
                <section className="auth-card auth-card--login">
                    <h1 className="auth-form-heading auth-form-heading--login">
                        Welcome Back!
                    </h1>
                    <p className="auth-form-description auth-form-description--login">
                        Log in to access your RepairLoop account.
                    </p>

                    {/* Google Login */}
                    <button
                        type="button"
                        className="auth-google-button auth-google-button--login"
                        onClick={startGoogleLogin}
                        disabled={loading}
                    >
                        <img
                            src={googleIcon}
                            alt="Google"
                            className="auth-google-logo"
                        />

                        <span className="auth-google-text">
                            Continue with Google
                        </span>
                    </button>

                    {/* Divider */}
                    <div className="auth-divider auth-divider--login">
                        <span className="auth-divider-line"></span>
                        <p className="auth-divider-text">
                            <span>OR LOG IN</span>
                        </p>
                        <span className="auth-divider-line"></span>
                    </div>

                    <form onSubmit={handleSubmit} noValidate>
                        {/* Email */}
                        <div className="auth-field auth-field--login-email">
                            <label
                                className="auth-label"
                                htmlFor="login-email"
                            >
                                Email Address
                            </label>

                            <input
                                id="login-email"
                                className={`auth-input ${
                                    errors.email ? "auth-input--error" : ""
                                }`}
                                type="email"
                                name="email"
                                placeholder="Enter your email address"
                                value={formData.email}
                                onChange={handleChange}
                                autoComplete="email"
                            />
                            {errors.email && (
                                <span className="auth-field-error">
                                    {errors.email}
                                </span>
                            )}
                        </div>

                        {/* Password */}
                        <div className="auth-field auth-field--login-password">
                            <label
                                className="auth-label"
                                htmlFor="login-password"
                            >
                                Password
                            </label>

                            <div className="auth-password-wrapper">
                                <input
                                    id="login-password"
                                    className={`auth-input auth-password-input ${
                                        errors.password ? "auth-input--error" : ""
                                    }`}
                                    type={showPassword ? "text" : "password"}
                                    name="password"
                                    placeholder="Enter your password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    autoComplete="current-password"
                                />

                                <button
                                    type="button"
                                    className="auth-password-toggle"
                                    onClick={() =>
                                        setShowPassword((previous) => !previous)
                                    }
                                    aria-label={
                                        showPassword
                                            ? "Hide password"
                                            : "Show password"
                                    }
                                >
                                    <PasswordVisibilityIcon visible={showPassword} />
                                </button>
                            </div>

                            {errors.password && (
                                <span className="auth-field-error">
                                    {errors.password}
                                </span>
                            )}
                        </div>

                        {/* Remember me and Forgot Password */}
                        <div className="auth-login-options">
                            <label className="auth-remember-me">
                                <input
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(event) =>
                                        setRememberMe(event.target.checked)
                                    }
                                />
                                <span>Remember me</span>
                            </label>

                            <Link
                                to="/forgot-password"
                                className="auth-forgot-password"
                            >
                                Forgot Password?
                            </Link>
                        </div>

                        {/* Login button */}
                        <button
                            type="submit"
                            className="auth-submit-button auth-submit-button--login"
                            disabled={loading}
                        >
                            {loading ? "Logging in..." : "Log In"}
                        </button>
                    </form>

                    {/* Registration link */}
                    <p className="auth-login-link auth-login-link--register">
                        Don't have an account?{" "}
                        <Link to="/register">
                            Create an account
                        </Link>
                    </p>

                    {/* Server feedback */}
                    {serverMessage && (
                        <p
                            className={`auth-feedback auth-feedback--${messageType} auth-feedback--login`}
                        >
                            {serverMessage}
                        </p>
                    )}
                </section>
            </main>
        </div>
    );
};

export default LoginPage;