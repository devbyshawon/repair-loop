import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, } from "react-router-dom";

import AuthBranding from "../../components/auth/AuthBranding";
import { forgotPassword, resendPasswordResetLink, validateResetToken, 
    resetPassword, } from "../../services/authService";

import "../../styles/auth.css";
import "../../styles/auth-password-reset.css";

import UnLockIcon from "../../assets/icons/forgetPass.svg";
import EmailIcon from "../../assets/icons/EmailIcon.svg";
import Email from "../../assets/icons/Mail.svg"
import LockIcon from "../../assets/icons/lock.svg";
import SuccessImage from "../../assets/icons/success.svg"
import WarningImage from "../../assets/icons/expired.svg"
import { PasswordVisibilityIcon } from "../../components/auth/PasswordVisibilityIcon";

const ResetFeedback = ({ message, type }) => {
    if (!message) return null;

    return (
        <div
            className={`password-reset-feedback password-reset-feedback--${type}`}
            role="status"
            aria-live="polite"
        >
            {message}
        </div>
    );
};

export const ForgotPasswordPage = () => {
    const navigate = useNavigate();
    const [email, setEmail] = useState("");
    const [error, setError] = useState("");
    const [feedback, setFeedback] = useState("");
    const [feedbackType, setFeedbackType] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setFeedback("");
        setFeedbackType("");

        const normalizedEmail = email.trim().toLowerCase();
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!normalizedEmail) {
            setError("Email address is required.");
            return;
        }

        if (!emailPattern.test(normalizedEmail)) {
            setError("Please enter a valid email address.");
            return;
        }

        try {
            setIsSubmitting(true);
            const response = await forgotPassword(normalizedEmail);
            navigate("/reset-email-sent", {
                state: {
                    email: normalizedEmail,
                    emailSent: response.emailSent !== false,
                },
            });
        } catch (requestError) {
            setFeedbackType("error");
            setFeedback(
                requestError.response?.data?.message ||
                "Unable to process your request. Please try again."
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="auth-page">
            {/* Left Banding Panel */}
            <AuthBranding 
                title={<>Account<br />Recovery</>}
                description={
                    <>
                        Forgot your password?<br />
                        Don't worry. We'll help you<br />
                        securely regain access to<br />
                        your RepairLoop account.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            {/* Right Recovery Password Panel */}
            <main className="auth-main">
                <section className="auth-card">
                    <div className="password-reset-content">
                        <div className="password-reset-icon">
                            <img src={UnLockIcon} alt="Lock"/>
                        </div>

                        <h2 className="password-reset-heading">
                            Forgot Password?
                        </h2>

                        <p className="password-reset-description">
                            Enter the email address associated with your account.
                            We'll send you a link to reset your password.
                        </p>

                        <form
                            className="password-reset-form"
                            onSubmit={handleSubmit}
                            noValidate
                        >
                            <div className="password-reset-field">
                                <label htmlFor="forgotEmail">
                                    Email Address
                                </label>

                                <input
                                    id="forgotEmail"
                                    type="email"
                                    placeholder="Enter your email address"
                                    value={email}
                                    onChange={(event) => {
                                        setEmail(event.target.value);
                                        setError("");
                                        setFeedback("");
                                    }}
                                    autoComplete="email"
                                    aria-invalid={Boolean(error)}
                                    required
                                />

                                {error && (
                                    <span className="password-reset-field-error">
                                        {error}
                                    </span>
                                )}
                            </div>

                            <ResetFeedback
                                message={feedback}
                                type={feedbackType}
                            />

                            <button
                                type="submit"
                                className="password-reset-button"
                                disabled={isSubmitting}
                            >
                                {isSubmitting
                                    ? "Sending..."
                                    : "Send Reset Link"}
                            </button>
                        </form>

                        <p className="password-reset-back">
                            Remember your password?{" "}
                            <Link to="/login">Back to Login</Link>
                        </p>
                    </div>
                </section>
            </main>
        </div>
    )
};

export const ResetEmailSentPage = () => {
    const location = useLocation();
    const [email, setEmail] = useState(location.state?.email || "");
    const [feedback, setFeedback] = useState(
        location.state?.emailSent === false
            ? "We couldn't send the email right now. Please try again."
            : ""
    );
    const [feedbackType, setFeedbackType] = useState(
        location.state?.emailSent === false ? "warning" : ""
    );
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleResend = async () => {
        if (!email) {
            setFeedbackType("error");
            setFeedback("Please return to the previous page and enter your email.");
            return;
        }
        
        try {
            setIsSubmitting(true);
            setFeedback("");
            setFeedbackType("");

            const response = await resendPasswordResetLink(email);
            if (response.emailSent === false) {
                setFeedbackType("warning");
                setFeedback(
                    "We couldn't send the email right now. Please try again later."
                );
            } else {
                setFeedbackType("success");
                setFeedback(
                    "If an account exists with this email, reset instructions will be sent."
                );
            }
        } catch (error) {
            setFeedbackType("error");
            setFeedback(
                error.response?.data?.message ||
                "Unable to resend the reset email. Please try again."
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="auth-page">
            {/* Left Banding Panel */}
            <AuthBranding 
                title={<>Check Your Inbox!</>}
                description={
                    <>
                        We've sent your password reset<br />
                        instructions. Follow the link in your email<br />
                        to securely regain access to your<br />
                        RepairLoop account.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            {/* Right Recovery Password Panel */}
            <main className="auth-main">
                <section className="auth-card">
                    <div>
                        <div className="password-reset-icon">
                            <img src={EmailIcon} alt="Email" />
                        </div>

                        <h2 className="password-reset-heading">
                            Check Your Email
                        </h2>

                        <p className="password-reset-description">
                            If an account exists with the email address you entered,<br />
                            you'll receive a password reset link shortly.
                        </p>

                        {email && (
                            <div className="password-reset-email-box">
                                <div className="password-reset-email-label">
                                    <img src={Email} alt="Email" height="20" width="20"/>
                                    <span>Email address</span>
                                </div>
                                <strong>{email}</strong>
                            </div>
                        )}

                        <p className="password-reset-instructions">
                            Please check your inbox and spam folder.
                        </p>

                        <p className="password-reset-instructions">
                            The reset link is time-limited for your security.
                        </p>

                        <ResetFeedback
                            message={feedback}
                            type={feedbackType}
                        />

                        <button
                            type="button"
                            className="password-resend-button"
                            onClick={handleResend}
                            disabled={isSubmitting}
                        >
                            {isSubmitting
                            ? "Sending..."
                            : "Resend Reset Link"}
                        </button>

                        <p className="password-reset-back">
                            Back to{" "}
                            <Link to="/login">Login</Link>
                        </p>
                    </div>
                </section>
            </main>
        </div>
    )
};

export const ResetPasswordPage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const token = new URLSearchParams(location.search).get("token");
    const [isValidating, setIsValidating] = useState(true);
    const [tokenValid, setTokenValid] = useState(false);
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [errors, setErrors] = useState({});
    const [feedback, setFeedback] = useState("");
    const [feedbackType, setFeedbackType] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        let active = true;
        const checkToken = async () => {
            if (!token) {
                navigate("/reset-password-expired", { replace: true });
                return;
            }

            try {
                const response = await validateResetToken(token);
                if (!active) return;
                if (response.success && response.code === "VALID_TOKEN") {
                    setTokenValid(true);
                } else {
                    navigate("/reset-password-expired", {
                        replace: true,
                    });
                }
            } catch (error) {
                if (!active) return;
                navigate("/reset-password-expired", {
                    replace: true,
                    state: {
                        reason: error.response?.data?.code || "INVALID_TOKEN",
                    },
                });
            } finally {
                if (active) setIsValidating(false);
            }
        };
        checkToken();
        return () => {
            active = false;
        };
    }, [token, navigate]);

    const validateForm = () => {
        const newErrors = {};
        if (!newPassword) {
            newErrors.newPassword = "New password is required.";
        } else if (newPassword.length < 8) {
            newErrors.newPassword = "Password must contain at least 8 characters.";
        } else if (!/[A-Z]/.test(newPassword)) {
            newErrors.newPassword = "Password must contain at least one uppercase letter.";
        } else if (!/[a-z]/.test(newPassword)) {
            newErrors.newPassword = "Password must contain at least one lowercase letter.";
        } else if (!/[0-9]/.test(newPassword)) {
            newErrors.newPassword = "Password must contain at least one number.";
        }

        if (!confirmPassword) {
            newErrors.confirmPassword = "Please confirm your password.";
        } else if (newPassword !== confirmPassword) {
            newErrors.confirmPassword = "Passwords do not match.";
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setFeedback("");
        setFeedbackType("");
        if (!validateForm()) return;

        try {
            setIsSubmitting(true);
            const response = await resetPassword(
                token,
                newPassword,
                confirmPassword
            );
            if (response.success && response.code === "PASSWORD_RESET_SUCCESS") {
                navigate("/password-reset-success", { replace: true });
            }
        } catch (error) {
            const code = error.response?.data?.code;
            if (code === "TOKEN_EXPIRED" || code === "INVALID_TOKEN") {
                navigate("/reset-password-expired", {
                    replace: true,
                    state: { reason: code },
                });
                return;
            }

            setFeedbackType("error");
            setFeedback(
                error.response?.data?.message ||
                "Unable to reset your password. Please try again."
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isValidating) {
        return (
            <div className="auth-page">
                <AuthBranding
                    title={<>Secure Your<br />Account</>}
                    description={
                        <>
                            We're checking your password<br />
                            reset link to keep your account<br />
                            safe and secure.
                        </>
                    }
                    footer={"Your account security matter to us"}
                />

                <main className="auth-main">
                    <section className="auth-card">
                        <div className="password-reset-content">
                            <div className="password-reset-spinner" />

                            <h2 className="password-reset-heading">
                                Verifying Reset Link
                            </h2>

                            <p className="password-reset-description">
                                Please wait while we verify your link.
                            </p>
                        </div>
                    </section>
                </main>
            </div>
        );
    }

    if (!tokenValid) return null;

    return (
        <div className="auth-page">
            <AuthBranding
                title={<>Secure Your Account</>}
                description={
                    <>
                        Create a new password to<br />
                        protect your RepairLoop<br />
                        account and continue securely.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            <main className="auth-main">
                <section className="auth-card">
                    <div className="password-reset-content">
                        <div className="password-reset-icon">
                            <img src={LockIcon} alt="Lock" />
                        </div>

                        <h2 className="password-reset-heading">
                            Create a New Password
                        </h2>

                        <p className="password-reset-description">
                            Choose a strong password you haven't used before.
                        </p>

                        <form
                            className="password-reset-form"
                            onSubmit={handleSubmit}
                            noValidate
                        >
                            <div className="password-reset-field">
                                <label htmlFor="newPassword">
                                    New Password
                                </label>

                                <div className="password-reset-password-wrapper">
                                    <input
                                        id="newPassword"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Enter your new password"
                                        value={newPassword}
                                        onChange={(event) => {
                                            setNewPassword(event.target.value);
                                            setErrors((previous) => ({
                                                ...previous,
                                                newPassword: "",
                                            }));
                                        }}
                                        autoComplete="new-password"
                                        aria-invalid={Boolean(errors.newPassword)}
                                        required
                                    />

                                    <button
                                        type="button"
                                        className="password-reset-toggle"
                                        onClick={() =>
                                            setShowPassword(
                                                (previous) => !previous
                                            )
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

                                {errors.newPassword && (
                                    <span className="password-reset-field-error">
                                        {errors.newPassword}
                                    </span>
                                )}
                            </div>

                            <div className="password-reset-field">
                                <label htmlFor="confirmNewPassword">
                                    Confirm New Password
                                </label>

                                <div className="password-reset-password-wrapper">
                                    <input
                                        id="confirmNewPassword"
                                        type={showConfirmPassword ? "text" : "password"}
                                        placeholder="Re-enter your new password"
                                        value={confirmPassword}
                                        onChange={(event) => {
                                            setConfirmPassword(event.target.value);
                                            setErrors((previous) => ({
                                                ...previous,
                                                confirmPassword: "",
                                            }));
                                        }}
                                        autoComplete="new-password"
                                        aria-invalid={Boolean(errors.confirmPassword)}
                                        required
                                    />

                                    <button
                                        type="button"
                                        className="password-reset-toggle"
                                        onClick={() =>
                                            setShowConfirmPassword(
                                                (previous) => !previous
                                            )
                                        }
                                        aria-label={
                                            showPassword
                                                ? "Hide confirm password"
                                                : "Show confirm password"
                                        }
                                    >
                                        <PasswordVisibilityIcon visible={showConfirmPassword} />
                                    </button>
                                </div>

                                {errors.confirmPassword && (
                                    <span className="password-reset-field-error">
                                        {errors.confirmPassword}
                                    </span>
                                )}
                            </div>

                            <div className="password-reset-password-hint">
                                Your password must contain at least 8 characters,
                                one uppercase letter, one lowercase letter,
                                and one number.
                            </div>

                            <ResetFeedback
                                message={feedback}
                                type={feedbackType}
                            />

                            <button
                                type="submit"
                                className="password-reset-button"
                                disabled={isSubmitting}
                            >
                                {isSubmitting ? "Updating Password..." : "Reset Password"}
                            </button>
                        </form>

                        <p className="password-reset-back">
                            Back to{" "}
                            <Link to="/login">Login</Link>
                        </p>
                    </div>
                </section>
            </main>
        </div>
    );
};

export const PasswordResetSuccessPage = () => {
    return (
        <div className="auth-page">
            <AuthBranding
                title={<>You're All<br />Set!</>}
                description={
                    <>
                        Your password has been<br />
                        updated successfully. You<br />
                        can now securely access<br />
                        your RepairLoop account.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            <main className="auth-main">
                <section className="auth-card">
                    <div className="password-reset-content">
                        <div className="password-reset-icon">
                            <img src={SuccessImage} alt="Success" />
                        </div>

                        <h2 className="password-reset-heading">
                            Password Updated!
                        </h2>

                        <p className="password-reset-description">
                            Your password has been successfully updated.
                            You can now log in using your new password.
                        </p>

                        <div className="password-reset-success-message">
                            <img src={SuccessImage} alt="" />
                            <p>
                                Your RepairLoop account is now protected
                                with your new password.
                            </p>
                        </div>

                        <Link
                            to="/login"
                            className="password-reset-button password-reset-button--link"
                        >
                            Continue to Login
                        </Link>
                    </div>
                </section>
            </main>
        </div>
    );
};

export const ResetPasswordExpiredPage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [email, setEmail] = useState("");
    const [error, setError] = useState("");
    const [feedback, setFeedback] = useState("");
    const [feedbackType, setFeedbackType] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const reason = location.state?.reason;

    const handleResend = async (event) => {
        event.preventDefault();
        setError("");
        setFeedback("");
        setFeedbackType("");

        const normalizedEmail = email.trim().toLowerCase();
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!normalizedEmail) {
            setError("Email address is required.");
            return;
        }
        if (!emailPattern.test(normalizedEmail)) {
            setError("Please enter a valid email address.");
            return;
        }

        try {
            setIsSubmitting(true);
            const response = await resendPasswordResetLink(normalizedEmail);
            navigate("/reset-email-sent", {
                state: {
                    email: normalizedEmail,
                    emailSent: response.emailSent !== false,
                },
            });
        } catch (requestError) {
            setFeedbackType("error");
            setFeedback(
                requestError.response?.data?.message ||
                "Unable to send a new reset link. Please try again."
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="auth-page">
            <AuthBranding
                title={<>Need a New Link?</>}
                description={
                    <>
                        Your password reset link is no longer<br />
                        valid. Request a new link to securely<br />
                        regain access to your RepairLoop<br />
                        account.
                    </>
                }
                footer={"Your account security matter to us"}
            />

            <main className="auth-main">
                <section className="auth-card">
                    <div className="password-reset-content">
                        <div className="password-reset-icon">
                            <img src={WarningImage} alt="Warning" />
                        </div>

                        <h2 className="password-reset-heading">
                            Reset Link Expired
                        </h2>

                        <p className="password-reset-description">
                            {reason === "INVALID_TOKEN"
                                ? "This password reset link is invalid or has already been used."
                                : "This password reset link has expired. Request a new link to reset your password."}
                        </p>

                        <form
                            className="password-reset-form"
                            onSubmit={handleResend}
                            noValidate
                        >
                            <div className="password-reset-field">
                                <label htmlFor="expiredResetEmail">
                                    Email Address
                                </label>

                                <input
                                    id="expiredResetEmail"
                                    type="email"
                                    placeholder="Enter your email address"
                                    value={email}
                                    onChange={(event) => {
                                        setEmail(event.target.value);
                                        setError("");
                                        setFeedback("");
                                    }}
                                    autoComplete="email"
                                    aria-invalid={Boolean(error)}
                                    required
                                />

                                {error && (
                                    <span className="password-reset-field-error">
                                        {error}
                                    </span>
                                )}
                            </div>

                            <ResetFeedback
                                message={feedback}
                                type={feedbackType}
                            />

                            <button
                                type="submit"
                                className="password-reset-button"
                                disabled={isSubmitting}
                            >
                                {isSubmitting
                                    ? "Sending..."
                                    : "Request New Reset Link"}
                            </button>
                        </form>

                        <p className="password-reset-back">
                            Back to{" "}
                            <Link to="/login">Login</Link>
                        </p>
                    </div>
                </section>
            </main>
        </div>
    );
};