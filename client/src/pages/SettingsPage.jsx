import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API from "../services/authService";
import "../styles/settings.css";

const initialProfile = {
    fullName: "",
    email: "",
    phone: "",
    role: "",
    isActive: false,
    isEmailVerified: false,
    authProvider: "local",
    createdAt: "",
};

const initialPassword = {
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
};

function updateStoredSessionUser(updatedUser) {
    const locations = [sessionStorage, localStorage];
    for (const storage of locations) {
        const storedUser = storage.getItem("repairloop_user");
        if (!storedUser) continue;
        try {
            const currentUser = JSON.parse(storedUser);
            storage.setItem(
                "repairloop_user",
                JSON.stringify({
                    ...currentUser,
                    ...updatedUser,
                })
            );
        } catch (error) {
            console.error("Unable to update stored user:", error);
        }
    }
}

function formatDate(value) {
    if (!value) { 
        return "Not available";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
    });
}

function getErrorMessage(error, fallback) {
    return (
        error.response?.data?.message ||
        error.response?.data?.error ||
        fallback
    );
}

export default function SettingsPage() {
    const [profile, setProfile] = useState(initialProfile);
    const [profileForm, setProfileForm] = useState({ fullName: "", phone: "" });

    const [passwordForm, setPasswordForm] = useState(initialPassword);

    const [loading, setLoading] = useState(true);
    const [savingProfile, setSavingProfile] = useState(false);
    const [changingPassword, setChangingPassword] = useState(false);

    const [profileMessage, setProfileMessage] = useState("");
    const [profileError, setProfileError] = useState("");
    const [passwordMessage, setPasswordMessage] = useState("");
    const [passwordError, setPasswordError] = useState("");
    const [loadError, setLoadError] = useState("");

    const isGoogleAccount =
        profile.authProvider?.toLowerCase() === "google";

    useEffect(() => {
        let mounted = true;
        const loadSettings = async () => {
            try {
                setLoading(true);
                setLoadError("");
                const response = await API.get("/settings");
                const user = response.data?.user;
                if (!user) {
                    throw new Error("Account information could not be loaded.");
                }

                if (!mounted) {
                    return;
                }

                const account = { ...initialProfile, ...user };
                setProfile(account);
                setProfileForm({
                    fullName: account.fullName || "",
                    phone: account.phone || "",
                });
            } catch (error) {
                if (mounted) {
                    setLoadError(
                        getErrorMessage(
                            error,
                            "Unable to load your account settings."
                        )
                    );
                }
            } finally {
                if (mounted) setLoading(false);
            }
        };

        loadSettings();
        return () => {
            mounted = false;
        };
    }, []);

    const handleProfileChange = (event) => {
        const { name, value } = event.target;
        setProfileForm((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    const handlePasswordChange = (event) => {
        const { name, value } = event.target;
        setPasswordForm((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    const handleProfileSubmit = async (event) => {
        event.preventDefault();
        setProfileMessage("");
        setProfileError("");
        try {
            setSavingProfile(true);
            const response = await API.patch("/settings/profile", {
                fullName: profileForm.fullName.trim(),
                phone: profileForm.phone.trim(),
            });

            const updatedUser = response.data?.user || {
                ...profile,
                ...profileForm,
            };

            const updatedProfile = {
                ...profile,
                ...updatedUser,
                fullName: updatedUser.fullName || profileForm.fullName.trim(),
                phone: updatedUser.phone ?? profileForm.phone.trim(),
            };

            setProfile(updatedProfile);
            setProfileForm({
                fullName: updatedProfile.fullName,
                phone: updatedProfile.phone || "",
            });

            updateStoredSessionUser({
                fullName: updatedProfile.fullName,
                phone: updatedProfile.phone,
            });

            setProfileMessage(
                response.data?.message || "Your profile has been updated successfully."
            );
        } catch (error) {
            setProfileError(
                getErrorMessage(error, "Unable to update your profile.")
            );
        } finally {
            setSavingProfile(false);
        }
    };

    const handlePasswordSubmit = async (event) => {
        event.preventDefault();

        setPasswordMessage("");
        setPasswordError("");

        if (
            passwordForm.newPassword !== passwordForm.confirmPassword
        ) {
            setPasswordError("The new passwords do not match.");
            return;
        }

        if (passwordForm.newPassword.length < 8) {
            setPasswordError("Your new password must contain at least 8 characters.");
            return;
        }

        try {
            setChangingPassword(true);

            const response = await API.patch("/settings/password", {
                currentPassword: passwordForm.currentPassword,
                newPassword: passwordForm.newPassword,
                confirmPassword: passwordForm.confirmPassword,
            });

            setPasswordForm(initialPassword);

            setPasswordMessage(
                response.data?.message || "Your password has been changed successfully."
            );
        } catch (error) {
            setPasswordError(
                getErrorMessage(error, "Unable to change your password.")
            );
        } finally {
            setChangingPassword(false);
        }
    };

    if (loading) {
        return (
            <div className="settings-page">
                <div className="settings-loading">
                    Loading your account settings...
                </div>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="settings-page">
                <div className="settings-header">
                    <div>
                        <h1>Account Settings</h1>
                        <p>Manage your profile and account security.</p>
                    </div>
                </div>

                <div className="settings-alert settings-alert-error">
                    {loadError}
                </div>

                <button
                    type="button"
                    className="settings-primary-button"
                    onClick={() => window.location.reload()}
                >
                    Try Again
                </button>
            </div>
        );
    }

    return (
        <div className="settings-page">
            <div className="settings-header">
                <div>
                    <h1>Account Settings</h1>
                    <p>
                        Manage your personal information, account details,
                        and security preferences.
                    </p>
                </div>
            </div>

            <div className="settings-content">
                <section className="settings-card">
                    <div className="settings-section-heading">
                        <div className="settings-section-icon">01</div>
                        <div>
                            <h2>Profile Information</h2>
                            <p>Update your personal account information.</p>
                        </div>
                    </div>

                    {profileMessage && (
                        <div className="settings-alert settings-alert-success">
                            {profileMessage}
                        </div>
                    )}

                    {profileError && (
                        <div className="settings-alert settings-alert-error">
                            {profileError}
                        </div>
                    )}

                    <form onSubmit={handleProfileSubmit}>
                        <div className="settings-form-grid">
                            <div className="settings-field">
                                <label htmlFor="settings-fullName">
                                    Full Name
                                </label>
                                <input
                                    id="settings-fullName"
                                    type="text"
                                    name="fullName"
                                    value={profileForm.fullName}
                                    onChange={handleProfileChange}
                                    minLength={2}
                                    maxLength={100}
                                    required
                                />
                            </div>

                            <div className="settings-field">
                                <label htmlFor="settings-phone">
                                    Phone Number
                                </label>
                                <input
                                    id="settings-phone"
                                    type="tel"
                                    name="phone"
                                    value={profileForm.phone}
                                    onChange={handleProfileChange}
                                    placeholder="e.g. +8801XXXXXXXXX"
                                />
                            </div>

                            <div className="settings-field">
                                <label htmlFor="settings-email">
                                    Email Address
                                </label>
                                <input
                                    id="settings-email"
                                    type="email"
                                    value={profile.email}
                                    readOnly
                                    disabled
                                />
                                <small>Email address cannot be changed here.</small>
                            </div>

                            <div className="settings-field">
                                <label htmlFor="settings-role">
                                    Account Role
                                </label>
                                <input
                                    id="settings-role"
                                    type="text"
                                    value={profile.role}
                                    readOnly
                                    disabled
                                />
                            </div>
                        </div>

                        <div className="settings-form-actions">
                            <button
                                type="submit"
                                className="settings-primary-button"
                                disabled={savingProfile}
                            >
                                {savingProfile ? "Saving..." : "Save Changes"}
                            </button>
                        </div>
                    </form>
                </section>

                <section className="settings-card">
                    <div className="settings-section-heading">
                        <div className="settings-section-icon">02</div>
                        <div>
                            <h2>Account Information</h2>
                            <p>Review your account status and registration details.</p>
                        </div>
                    </div>

                    <div className="settings-information-grid">
                        <div className="settings-information-item">
                            <span>Email Verification</span>
                            <strong
                                className={
                                    profile.isEmailVerified
                                        ? "settings-status settings-status-success"
                                        : "settings-status settings-status-warning"
                                }
                            >
                                {profile.isEmailVerified
                                    ? "Verified"
                                    : "Not Verified"}
                            </strong>
                        </div>

                        <div className="settings-information-item">
                            <span>Account Status</span>
                            <strong
                                className={
                                    profile.isActive
                                        ? "settings-status settings-status-success"
                                        : "settings-status settings-status-warning"
                                }
                            >
                                {profile.isActive ? "Active" : "Inactive"}
                            </strong>
                        </div>

                        <div className="settings-information-item">
                            <span>Sign-in Method</span>
                            <strong>
                                {isGoogleAccount ? "Google Account" : "Email and Password"}
                            </strong>
                        </div>

                        <div className="settings-information-item">
                            <span>Member Since</span>
                            <strong>{formatDate(profile.createdAt)}</strong>
                        </div>
                    </div>
                </section>

                <section className="settings-card">
                    <div className="settings-section-heading">
                        <div className="settings-section-icon">03</div>
                        <div>
                            <h2>Password and Security</h2>
                            <p>Keep your RepairLoop account secure.</p>
                        </div>
                    </div>

                    {isGoogleAccount ? (
                        <div className="settings-google-notice">
                            <strong>Google-managed account</strong>
                            <p>
                                Your account uses Google authentication.
                                Password changes must be managed through your
                                Google Account.
                            </p>
                            <a
                                href="https://myaccount.google.com/security"
                                target="_blank"
                                rel="noreferrer"
                            >
                                Manage Google Security
                            </a>
                        </div>
                    ) : (
                        <>
                            {passwordMessage && (
                                <div className="settings-alert settings-alert-success">
                                    {passwordMessage}
                                </div>
                            )}

                            {passwordError && (
                                <div className="settings-alert settings-alert-error">
                                    {passwordError}
                                </div>
                            )}

                            <form onSubmit={handlePasswordSubmit}>
                                <div className="settings-password-fields">
                                    <div className="settings-field">
                                        <label htmlFor="currentPassword">
                                            Current Password
                                        </label>
                                        <input
                                            id="currentPassword"
                                            type="password"
                                            name="currentPassword"
                                            value={passwordForm.currentPassword}
                                            onChange={handlePasswordChange}
                                            autoComplete="current-password"
                                            required
                                        />
                                    </div>

                                    <div className="settings-form-grid">
                                        <div className="settings-field">
                                            <label htmlFor="newPassword">
                                                New Password
                                            </label>
                                            <input
                                                id="newPassword"
                                                type="password"
                                                name="newPassword"
                                                value={passwordForm.newPassword}
                                                onChange={handlePasswordChange}
                                                minLength={8}
                                                autoComplete="new-password"
                                                required
                                            />
                                            <small>
                                                At least 8 characters, including
                                                uppercase, lowercase, and a number.
                                            </small>
                                        </div>

                                        <div className="settings-field">
                                            <label htmlFor="confirmPassword">
                                                Confirm New Password
                                            </label>
                                            <input
                                                id="confirmPassword"
                                                type="password"
                                                name="confirmPassword"
                                                value={passwordForm.confirmPassword}
                                                onChange={handlePasswordChange}
                                                minLength={8}
                                                autoComplete="new-password"
                                                required
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="settings-password-button">
                                    <p className="settings-password-footer">
                                        Forgot your password? {" "}
                                        <a href="/forgot-password" data-discover="true">Reset</a>
                                    </p>

                                    <button
                                        type="submit"
                                        className="settings-primary-button"
                                        disabled={changingPassword}
                                    >
                                        {changingPassword
                                            ? "Updating..."
                                            : "Change Password"}
                                    </button>
                                </div>
                                
                            </form>
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}