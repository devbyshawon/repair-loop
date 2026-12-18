import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import API from "../../services/authService";
import { getSession, clearSession } from "../../utils/authSession";

import LoanDeviceManagement from "../../features/loan-devices/LoanDeviceManagement";
import LoanRequestManagement from "../../features/loan-devices/LoanRequestManagement";
import LoanAgreementManagement from "../../features/loan-devices/LoanAgreementManagement";

import "../../styles/f4f8.css";

function errorMessage(error) {
    return (
        error.response?.data?.message ||
        error.message ||
        "Unable to complete the request."
    );
}

function LoanAdministrationPage() {
    const [session, setSession] = useState(getSession);

    const [pool, setPool] = useState({
        version: -1,
        devices: [],
        error: "",
    });

    const [poolVersion, setPoolVersion] = useState(0);
    const [notice, setNotice] = useState("");
    const [accessBlocked, setAccessBlocked] = useState(false);
    const [workflowVersion, setWorkflowVersion] = useState(0);

    const hasStaffRole = ["Manager", "Admin"].includes(session?.user?.role);
    const canManage = hasStaffRole && !accessBlocked;

    const devices = pool.devices;
    const loading = canManage && pool.version !== poolVersion;

    const error =
        pool.version === poolVersion || accessBlocked
            ? pool.error
            : "";

    const handleAccessError = useCallback((requestError) => {
        if ([401, 403].includes(requestError.response?.status)) {
            setAccessBlocked(true);

            setPool((current) => ({
                ...current,
                devices: [],
                error: errorMessage(requestError),
            }));
        }
    }, []);

    useEffect(() => {
        if (!canManage) return undefined;

        const controller = new AbortController();

        async function loadPool() {
            try {
                const { data } = await API.get("/loan-devices/manage", {
                    signal: controller.signal,
                });

                if (controller.signal.aborted) return;

                if (!data.success || !Array.isArray(data.devices)) {
                    throw new Error(
                        "The server returned an invalid loan-device list."
                    );
                }

                setPool({
                    version: poolVersion,
                    devices: data.devices,
                    error: "",
                });
            } catch (requestError) {
                if (!controller.signal.aborted) {
                    setPool({
                        version: poolVersion,
                        devices: [],
                        error: errorMessage(requestError),
                    });

                    handleAccessError(requestError);
                }
            }
        }

        loadPool();

        return () => controller.abort();
    }, [canManage, poolVersion, handleAccessError]);

    async function handleCreate(details) {
        setNotice("");

        try {
            const { data } = await API.post("/loan-devices", details);

            if (!data.success || !data.device?._id) {
                throw new Error(
                    "The server did not confirm the new device."
                );
            }

            setPool((current) => ({
                ...current,
                devices: [data.device, ...current.devices],
                error: "",
            }));

            setNotice("Loan device added.");
            setWorkflowVersion((value) => value + 1);
        } catch (requestError) {
            handleAccessError(requestError);

            throw new Error(errorMessage(requestError), {
                cause: requestError,
            });
        }
    }

    async function handleUpdate(deviceId, details) {
        setNotice("");

        try {
            const { data } = await API.patch(
                `/loan-devices/${encodeURIComponent(deviceId)}`,
                details
            );

            if (!data.success || !data.device?._id) {
                throw new Error(
                    "The server did not confirm the updated device."
                );
            }

            setPool((current) => ({
                ...current,
                devices: current.devices.map((device) =>
                    device._id === deviceId ? data.device : device
                ),
                error: "",
            }));

            setNotice("Loan device updated.");
            setWorkflowVersion((value) => value + 1);
        } catch (requestError) {
            handleAccessError(requestError);

            throw new Error(errorMessage(requestError), {
                cause: requestError,
            });
        }
    }

    function handleWorkflowChange() {
        setPoolVersion((value) => value + 1);
        setWorkflowVersion((value) => value + 1);
    }

    function handleSignOut() {
        clearSession();
        setSession(null);

        setPool({
            version: -1,
            devices: [],
            error: "",
        });

        setPoolVersion(0);
        setNotice("");
        setAccessBlocked(false);
    }

    return (
        <main className="repair-page f4-workspace f4-admin-workspace">
            <header className="repair-page-header">
                <div>
                    <h1>Loan Device Administration</h1>
                    <p>
                        Manage the temporary device pool, customer requests,
                        loan issuing and device returns.
                    </p>
                </div>

            </header>

            {!session && (
                <section className="repair-list-card f4-access-panel">
                    <h2>Authentication required</h2>
                    <p>Sign in to access loan device administration.</p>
                    <Link to="/login" className="repair-primary-btn">
                        Go to shared login
                    </Link>
                </section>
            )}

            {session && !canManage && (
                <section className="repair-list-card f4-access-panel">
                    <h2>Management access required</h2>
                    <p>
                        This page requires an active Manager or Admin account.
                        Sign in again with an authorized account to continue.
                    </p>

                    {error && (
                        <div className="repair-alert f4-alert-error" role="alert">
                            {error}
                        </div>
                    )}

                    <Link to="/login" className="repair-primary-btn">
                        Go to shared login
                    </Link>
                </section>
            )}

            {canManage && (
                <div className="f4-page-content">
                    {notice && (
                        <div
                            className="repair-alert f4-alert-success"
                            role="status"
                        >
                            <span>{notice}</span>
                            <button
                                type="button"
                                className="f4-alert-close"
                                aria-label="Dismiss notification"
                                onClick={() => setNotice("")}
                            >
                                ×
                            </button>
                        </div>
                    )}

                    <LoanDeviceManagement
                        devices={devices}
                        loading={loading}
                        error={error}
                        onRefresh={() =>
                            setPoolVersion((value) => value + 1)
                        }
                        onCreate={handleCreate}
                        onUpdate={handleUpdate}
                    />

                    <LoanRequestManagement
                        refreshKey={workflowVersion}
                        onDecision={handleWorkflowChange}
                        onAccessDenied={handleAccessError}
                    />

                    <LoanAgreementManagement
                        refreshKey={workflowVersion}
                        onChanged={handleWorkflowChange}
                        onAccessDenied={handleAccessError}
                    />
                </div>
            )}
        </main>
    );
}

export default LoanAdministrationPage;