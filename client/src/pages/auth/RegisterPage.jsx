import { useState } from "react";

import AuthBranding from "../../components/auth/AuthBranding";
import { registerCustomer, googleRegister } from "../../services/authService";
import { GoogleLogin } from "@react-oauth/google";

import bangladeshFlag from "../../assets/icons/bangladesh.svg";

import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";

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

            if (response.success && response.emailSent) {
                setMessageType("success");

                setServerMessage(
                    "Your account has been created successfully! " +
                    "Please check your email to verify your account."
                );

                setFormData({
                    fullName: "",
                    email: "",
                    phone: "",
                    password: "",
                    confirmPassword: "",
                    acceptedTerms: false,
                });

            } else if (response.success && !response.emailSent) {
                setMessageType("warning");

                setServerMessage(
                    "Your account was created, but we couldn't send the " +
                    "verification email. Please try requesting a new " +
                    "verification email later."
                );

                setFormData({
                    fullName: "",
                    email: "",
                    phone: "",
                    password: "",
                    confirmPassword: "",
                    acceptedTerms: false,
                });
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

    const handleGoogleRegistration = async (credentialResponse) => {
        if (!formData.acceptedTerms) {
            setErrors((previous) => ({
                ...previous,
                acceptedTerms: "Please accept the Terms and Conditions.",
            }));

            setMessageType("error");
            setServerMessage(
                "Please accept the Terms and Conditions first."
            );

            return;
        }

        setServerMessage("");
        setMessageType("");

        try {
            if (!credentialResponse.credential) {
                throw new Error("Google did not return an ID token.");
            }

            setIsSubmitting(true);

            const response = await googleRegister(
                credentialResponse.credential,
                formData.acceptedTerms
            );

            localStorage.setItem("repairloopToken", response.token);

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

    return (
        <div className="auth-page">

            {/* LEFT BRANDING PANEL */}
            <AuthBranding />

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
                    <div className="auth-google-button">
                        <GoogleLogin
                            onSuccess={handleGoogleRegistration}
                            onError={() => {
                                setMessageType("error");
                                setServerMessage(
                                    "Google authentication failed."
                                );
                            }}
                            text="continue_with"
                            theme="outline"
                            size="large"
                            shape="rectangular"
                            width="600"
                        />
                    </div>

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
                                    {showPassword ? (
                                        <VisibilityOff fontSize="small" />
                                    ) : (
                                        <Visibility fontSize="small" />
                                    )}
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
                                        <VisibilityOff fontSize="small" />
                                    ) : (
                                        <Visibility fontSize="small" />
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
                                className={`auth-feedback auth-feedback--${messageType}`}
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