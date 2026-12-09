import { useState } from "react";
import { useNavigate } from "react-router-dom";

import AuthBranding from "../../components/auth/AuthBranding";
import { registerCustomer, googleRegister } from "../../services/authService";

import bangladeshFlag from "../../assets/icons/bangladesh.svg";
import googleIcon from "../../assets/icons/google.svg"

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

const RegisterPage = () => {
    const [formData, setFormData] = useState({
        fullName: "",
        email: "",
        phone: "",
        password: "",
        confirmPassword: "",
        acceptedTerms: false,
    });

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [errors, setErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [serverMessage, setServerMessage] = useState("");
    const [messageType, setMessageType] = useState("");
    const navigate = useNavigate();

    const handleChange = (event) => {
        const { name, value, checked, type } = event.target;
        setFormData((previousData) => ({
            ...previousData,
            [name]: type === "checkbox" ? checked : value,
        }));

        setErrors((previousErrors) => ({
            ...previousErrors,
            [name]: "",
        }));

        setServerMessage("");
        setMessageType("");
    };

    const validateForm = () => {
        const newErrors = {};

        const fullName = formData.fullName.trim();
        const email = formData.email.trim().toLowerCase();
        const phone = formData.phone.replace(/\D/g, "");
        const password = formData.password;
        const confirmPassword = formData.confirmPassword;

        if (!fullName) {
            newErrors.fullName = "Full name is required.";
        } else if (fullName.length < 2 || fullName.length > 100) {
            newErrors.fullName =
                "Name must contain 2 to 100 characters.";
        }

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!email) {
            newErrors.email = "Email address is required.";
        } else if (!emailPattern.test(email)) {
            newErrors.email = "Enter a valid email address.";
        }

        if (!phone) {
            newErrors.phone = "Phone number is required.";
        } else if (phone.length < 7 || phone.length > 15) {
            newErrors.phone = "Enter a valid phone number.";
        }

        if (!password) {
            newErrors.password = "Password is required.";
        } else if (password.length < 8) {
            newErrors.password =
                "Password must contain at least 8 characters.";
        } else if (!/[A-Z]/.test(password)) {
            newErrors.password =
                "Password must contain an uppercase letter.";
        } else if (!/[a-z]/.test(password)) {
            newErrors.password =
                "Password must contain a lowercase letter.";
        } else if (!/[0-9]/.test(password)) {
            newErrors.password =
                "Password must contain a number.";
        }

        if (!confirmPassword) {
            newErrors.confirmPassword =
                "Please confirm your password.";
        } else if (password !== confirmPassword) {
            newErrors.confirmPassword =
                "Passwords do not match.";
        }

        if (!formData.acceptedTerms) {
            newErrors.acceptedTerms =
                "You must accept the Terms of Service and Privacy Policy.";
        }

        setErrors(newErrors);

        return Object.keys(newErrors).length === 0;
    };

    const preparePhoneNumber = (phone) => {
        let digits = phone.replace(/\D/g, "");

        // Remove leading zero from local format
        if (digits.startsWith("0")) {
            digits = digits.substring(1);
        }

        // Remove country code if entered manually
        if (digits.startsWith("880")) {
            digits = digits.substring(3);
        }

        return `+880${digits}`;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        setServerMessage("");
        setMessageType("");

        if (!validateForm()) {
            return;
        }

        setIsSubmitting(true);

        try {
            const registrationData = {
                fullName: formData.fullName.trim(),
                email: formData.email.trim().toLowerCase(),
                phone: preparePhoneNumber(formData.phone),
                password: formData.password,
                confirmPassword: formData.confirmPassword,
                acceptedTerms: formData.acceptedTerms,
            };

            const response = await registerCustomer(registrationData);

            if (response.success) {
                setFormData({
                    fullName: "",
                    email: "",
                    phone: "",
                    password: "",
                    confirmPassword: "",
                    acceptedTerms: false,
                });

                navigate("/verification-pending", {
                    state: {
                        email: registrationData.email,
                        emailSent: response.emailSent,
                    },
                });
            } else {
                setMessageType("error");
                setServerMessage(
                    response.message || "Registration failed. Please try again."
                );
            }
        } catch (error) {
            const responseData = error.response?.data;

            setMessageType("error");

            setServerMessage(
                responseData?.message ||
                "Registration failed. Please try again."
            );

        } finally {
            setIsSubmitting(false);
        }
    };

    
    const handleGoogleRegistration = async (codeResponse) => {
        if (!formData.acceptedTerms) {
            setErrors((previous) => ({
                ...previous,
                acceptedTerms: "Please accept the Terms and Conditions.",
            }));
            return;
        }

        if (codeResponse.error || !codeResponse.code) {
            setMessageType("error");
            setServerMessage(
                "Google authentication failed. Please try again."
            );
            return;
        }

        setServerMessage("");
        setMessageType("");
        setIsSubmitting(true);

        try {
            const response = await googleRegister(
                codeResponse.code,
                formData.acceptedTerms
            );

            localStorage.setItem(
                "repairloopToken",
                response.token
            );

            localStorage.setItem(
                "repairloopUser",
                JSON.stringify(response.user)
            );

            setMessageType("success");
            setServerMessage(response.message);

        } catch (error) {
            setMessageType("error");

            setServerMessage(
                error.response?.data?.message ||
                error.message ||
                "Google registration failed. Please try again."
            );

        } finally {
            setIsSubmitting(false);
        }
    };

    
    const startGoogleRegistration = () => {
        if (!formData.acceptedTerms) {
            setErrors((previous) => ({
                ...previous,
                acceptedTerms: "Please accept the Terms and Conditions.",
            }));

            setServerMessage("");
            setMessageType("");
            return;
        }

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

            callback: handleGoogleRegistration,

            error_callback: (error) => {
                setMessageType("error");
                setServerMessage(
                    error.type === "popup_closed"
                        ? "Google sign-in was cancelled."
                        : "Unable to open Google sign-in. Please try again."
                );
            },
        });

        codeClient.requestCode();
    };

    return (
        <div className="auth-page">

            {/* LEFT BRANDING PANEL */}
            <AuthBranding
                title={<>Welcome to<br />RepairLoop</>}
                description={
                    <>
                        Your trusted platform for reliable<br />
                        repair services and seamless<br />
                        service management.
                    </>
                }
                footer="Repair services, made simpler."
            />

            {/* RIGHT REGISTRATION AREA */}
            <main className="auth-main">

                <section className="auth-card">

                    {/* FORM HEADING */}
                    <h2 className="auth-form-heading">
                        Create your account
                    </h2>

                    <p className="auth-form-description">
                        Join RepairLoop and manage your repair services easily.
                    </p>

                    {/* GOOGLE REGISTRATION */}

                    
                    <button
                        type="button"
                        className="auth-google-button"
                        onClick={startGoogleRegistration}
                        disabled={isSubmitting}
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

                    {/* EMAIL DIVIDER */}
                    <div className="auth-divider">
                        <span className="auth-divider-line"></span>

                        <span className="auth-divider-text">
                            OR REGISTER WITH EMAIL
                        </span>

                        <span className="auth-divider-line"></span>
                    </div>

                    {/* REGISTRATION FORM */}
                    <form onSubmit={handleSubmit} noValidate>

                        {/* FULL NAME */}
                        <div className="auth-field auth-field--name">

                            <label
                                htmlFor="fullName"
                                className="auth-label"
                            >
                                Full Name
                            </label>

                            <input
                                id="fullName"
                                type="text"
                                name="fullName"
                                className={`auth-input ${
                                    errors.fullName ? "auth-input--error" : ""
                                }`}
                                placeholder="Enter your full name"
                                value={formData.fullName}
                                onChange={handleChange}
                                autoComplete="name"
                                maxLength={100}
                                aria-invalid={Boolean(errors.fullName)}
                                required
                            />

                            {errors.fullName && (
                                <span className="auth-field-error">
                                    {errors.fullName}
                                </span>
                            )}
                        </div>

                        {/* EMAIL */}
                        <div className="auth-field auth-field--email">

                            <label
                                htmlFor="email"
                                className="auth-label"
                            >
                                Email Address
                            </label>

                            <input
                                id="email"
                                type="email"
                                name="email"
                                className={`auth-input ${
                                    errors.email ? "auth-input--error" : ""
                                }`}
                                placeholder="Enter your email address"
                                value={formData.email}
                                onChange={handleChange}
                                autoComplete="email"
                                aria-invalid={Boolean(errors.email)}
                                required
                            />

                            {errors.email && (
                                <span className="auth-field-error">
                                    {errors.email}
                                </span>
                            )}
                        </div>

                        {/* PHONE NUMBER */}
                        <div className="auth-field auth-field--phone">

                            <label
                                htmlFor="phone"
                                className="auth-label"
                            >
                                Phone Number
                            </label>

                            <div className="auth-phone-wrapper">

                                <img
                                    src={bangladeshFlag}
                                    alt=""
                                    aria-hidden="true"
                                    className="auth-phone-flag"
                                />

                                <span className="auth-phone-prefix">
                                    +880
                                </span>

                                <span className="auth-phone-separator"></span>

                                <input
                                    id="phone"
                                    type="tel"
                                    name="phone"
                                    className={`auth-input auth-phone-input ${
                                        errors.phone ? "auth-input--error" : ""
                                    }`}
                                    placeholder="Enter your phone number"
                                    value={formData.phone}
                                    onChange={handleChange}
                                    autoComplete="tel-national"
                                    aria-invalid={Boolean(errors.phone)}
                                    required
                                />

                            </div>

                            {errors.phone && (
                                <span className="auth-field-error">
                                    {errors.phone}
                                </span>
                            )}
                        </div>

                        {/* PASSWORD */}
                        <div className="auth-field auth-field--password">

                            <label
                                htmlFor="password"
                                className="auth-label"
                            >
                                Password
                            </label>

                            <div className="auth-password-wrapper">

                                <input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    name="password"
                                    className={`auth-input auth-password-input ${
                                        errors.password ? "auth-input--error" : ""
                                    }`}
                                    placeholder="Create a password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    autoComplete="new-password"
                                    aria-invalid={Boolean(errors.password)}
                                    required
                                />

                                <button
                                    type="button"
                                    className="auth-password-toggle"
                                    onClick={() =>
                                        setShowPassword((previous) => !previous)
                                    }
                                    aria-label={
                                        showPassword ? "Hide password" : "Show password"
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

                        {/* CONFIRM PASSWORD */}
                        <div className="auth-field auth-field--confirm-password">

                            <label
                                htmlFor="confirmPassword"
                                className="auth-label"
                            >
                                Confirm Password
                            </label>

                            <div className="auth-password-wrapper">

                                <input
                                    id="confirmPassword"
                                    type={
                                        showConfirmPassword ? "text" : "password"
                                    }
                                    name="confirmPassword"
                                    className={`auth-input auth-password-input ${
                                        errors.confirmPassword ? "auth-input--error" : ""
                                    }`}
                                    placeholder="Re-enter your password"
                                    value={formData.confirmPassword}
                                    onChange={handleChange}
                                    autoComplete="new-password"
                                    aria-invalid={Boolean(errors.confirmPassword)}
                                    required
                                />

                                <button
                                    type="button"
                                    className="auth-password-toggle"
                                    onClick={() =>
                                        setShowConfirmPassword(
                                            (previous) => !previous
                                        )
                                    }
                                    aria-label={
                                        showConfirmPassword
                                            ? "Hide confirm password"
                                            : "Show confirm password"
                                    }
                                >
                                    {showConfirmPassword ? (
                                        <PasswordVisibilityIcon visible={showPassword} />
                                    ) : (
                                        <PasswordVisibilityIcon visible={showConfirmPassword} />
                                    )}
                                </button>

                            </div>

                            {errors.confirmPassword && (
                                <span className="auth-field-error">
                                    {errors.confirmPassword}
                                </span>
                            )}
                        </div>

                        {/* TERMS AND CONDITIONS */}
                        <div className="auth-terms">

                            <input
                                id="acceptedTerms"
                                type="checkbox"
                                name="acceptedTerms"
                                className="auth-terms-checkbox"
                                checked={formData.acceptedTerms}
                                onChange={handleChange}
                                aria-invalid={Boolean(errors.acceptedTerms)}
                                required
                            />

                            <label
                                htmlFor="acceptedTerms"
                                className="auth-terms-text"
                            >
                                I agree to the{" "}
                                <a href="#terms">Terms of Service</a>
                                {" "}and{" "}
                                <a href="#privacy">Privacy Policy</a>.
                            </label>

                        </div>

                        {/* TERMS VALIDATION */}
                        {errors.acceptedTerms && (
                            <span className="auth-terms-error">
                                {errors.acceptedTerms}
                            </span>
                        )}

                        {/* SERVER RESPONSE */}
                        {serverMessage && (
                            <div
                                className={`auth-feedback auth-feedback--register auth-feedback--${messageType}`}
                                role="status"
                                aria-live="polite"
                            >
                                {serverMessage}
                            </div>
                        )}

                        {/* CREATE ACCOUNT BUTTON */}
                        <button
                            type="submit"
                            className="auth-submit-button"
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? "Creating Account..." : "Create Account"}
                        </button>

                        {/* LOGIN LINK */}
                        <p className="auth-login-link">
                            Already have an account?{" "}
                            <a href="/login">Log in</a>
                        </p>

                    </form>

                </section>

            </main>

        </div>
    );
};

export default RegisterPage;