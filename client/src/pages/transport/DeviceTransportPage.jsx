import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import API from "../../services/authService";
import { clearSession, getSession } from "../../utils/authSession";

import TransportRequestForm from "../../features/transport/TransportRequestForm";
import TransportTaskCard from "../../features/transport/TransportTaskCard";
import "../../styles/repair-warranty.css";
import "../../features/transport/transport.css";

const errorText = (error) =>
    error.response?.data?.message ||
    "Cannot reach the server. Check the backend connection and retry.";

const emptyData = {
    tasks: [],
    options: [],
    staff: [],
    total: 0,
};

const PAGE_SIZE = 10;

export default function DeviceTransportPage() {
    const navigate = useNavigate();
    const session = getSession();

    const role = session?.user?.role;
    const manager = ["Manager", "Admin"].includes(role);

    const [page, setPage] = useState(1);
    const [status, setStatus] = useState("All");
    const [reload, setReload] = useState(0);

    const [data, setData] = useState({
        ...emptyData,
        key: "",
        error: "",
    });

    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const key = `${session?.user?.id}:${role}:${page}:${status}:${reload}`;
    const loading = data.key !== key;

    const onAuthError = useCallback(
        (error) => {
            if (error.response?.status === 401) {
                clearSession();
                navigate("/login", { replace: true });
            } else if (error.response?.status === 403) {
                setNotice({
                    severity: "error",
                    text: errorText(error),
                });
            }
        },
        [navigate]
    );

    useEffect(() => {
        const controller = new AbortController();

        async function load() {
            try {
                const config = { signal: controller.signal };

                const [history, options, directory] = await Promise.all([
                    API.get("/transport", {
                        ...config,
                        params: {
                            page,
                            limit: PAGE_SIZE,
                            status,
                        },
                    }),

                    role === "Customer"
                        ? API.get("/transport/options", config)
                        : Promise.resolve({ data: { options: [] } }),

                    manager
                        ? API.get("/transport/staff", config)
                        : Promise.resolve({ data: { staff: [] } }),
                ]);

                if (controller.signal.aborted) return;

                const total = history.data.total || 0;
                const lastPage = Math.max(
                    1,
                    Math.ceil(total / PAGE_SIZE)
                );

                if (page > lastPage) {
                    setPage(lastPage);
                    return;
                }

                setData({
                    key,
                    tasks: history.data.tasks || [],
                    total,
                    options: options.data.options || [],
                    staff: directory.data.staff || [],
                    error: "",
                });
            } catch (error) {
                if (controller.signal.aborted) return;

                onAuthError(error);

                setData({
                    ...emptyData,
                    key,
                    error: errorText(error),
                });
            }
        }

        load();

        return () => controller.abort();
    }, [key, page, status, role, manager, onAuthError]);

    async function mutate(run, success, onSuccess) {
        setBusy(true);
        setNotice(null);

        try {
            await run();
            onSuccess?.();

            setNotice({
                severity: "success",
                text: success,
            });

            setReload((value) => value + 1);
            return { ok: true };
        } catch (error) {
            onAuthError(error);

            const message = errorText(error);

            setNotice({
                severity: "error",
                text: message,
            });

            return { ok: false, message };
        } finally {
            setBusy(false);
        }
    }

    function requestTask(body, onSuccess) {
        return mutate(
            () => API.post("/transport", body),
            "Transport request submitted. The manager will assign Delivery Staff.",
            () => {
                setPage(1);
                onSuccess?.();
            }
        );
    }

    function actOnTask(task, action, details) {
        const body = {
            expectedVersion: task.__v,
            ...details,
        };

        const url = `/transport/${task._id}/${action}`;

        const success =
            action === "assignment"
                ? "Delivery Staff assignment saved."
                : action === "cancel"
                    ? "Pending task cancelled; history retained."
                    : task.type === "LoanCollection"
                        ? "Loan collection completed. The device is awaiting F4 inspection."
                        : "Physical handover recorded and task completed.";

        return mutate(
            () =>
                action === "assignment"
                    ? API.patch(url, body)
                    : API.post(url, body),
            success
        );
    }

    const title =
        role === "Customer"
            ? "My Deliveries"
            : manager
                ? "Pickup & Delivery Management"
                : "My Delivery Tasks";

    const recordsTitle =
        role === "Customer"
            ? "Delivery History"
            : manager
                ? "Transport Records"
                : "Assigned Tasks";

    const totalPages = Math.max(
        1,
        Math.ceil(data.total / PAGE_SIZE)
    );

    const refresh = () => {
        setNotice(null);
        setReload((value) => value + 1);
    };

    return (
        <main className="warranty-page transport-page">
            <div className="warranty-page-inner transport-page-inner">
                <header className="warranty-page-header transport-page-header">
                    <div className="warranty-page-heading">
                        <h1>{title}</h1>
                        <p>
                            Manage device pickup, delivery and collection
                            activities.
                        </p>
                    </div>

                    
                </header>

                {notice && (
                    <div
                        className={`warranty-alert warranty-alert-${notice.severity}`}
                        role="alert"
                    >
                        <span>{notice.text}</span>
                        <button
                            type="button"
                            onClick={() => setNotice(null)}
                            aria-label="Dismiss notification"
                        >
                            ×
                        </button>
                    </div>
                )}

                {role === "Customer" && !loading && !data.error && (
                    <TransportRequestForm
                        options={data.options}
                        user={session.user}
                        busy={busy}
                        onRequest={requestTask}
                        onAuthError={onAuthError}
                    />
                )}

                {manager && !loading && !data.error && !data.staff.length && (
                    <div className="warranty-alert warranty-alert-info">
                        No active Delivery Staff accounts are available.
                        Create or activate one through shared account
                        administration before assigning tasks.
                    </div>
                )}

                {loading && (
                    <div className="warranty-loading" role="status">
                        <span className="warranty-loader" />
                        Loading transport records…
                    </div>
                )}

                {!loading && data.error && (
                    <div
                        className="warranty-alert warranty-alert-error"
                        role="alert"
                    >
                        {data.error}
                    </div>
                )}

                {!loading && !data.error && (
                    <section className="customer-panel transport-records-section">
                        <div className="customer-panel-heading">
                            <div>
                                <h2>{recordsTitle}</h2>
                                <p>
                                    View and manage your transport records.
                                </p>
                            </div>

                            <span className="warranty-total-count">
                                {data.total} record(s)
                            </span>
                        </div>

                        <div className="warranty-claims-toolbar transport-records-toolbar">
                            <label className="warranty-field transport-filter-control">
                                <span>Filter by status</span>
                                <select
                                    value={status}
                                    disabled={busy || loading}
                                    onChange={(event) => {
                                        setStatus(event.target.value);
                                        setPage(1);
                                    }}
                                >
                                    {[
                                        "All",
                                        "Pending",
                                        "Completed",
                                        "Cancelled",
                                    ].map((value) => (
                                        <option key={value} value={value}>
                                            {value}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <button
                                type="button"
                                className="manager-refresh-button"
                                disabled={busy || loading}
                                onClick={refresh}
                            >
                                {loading ? "Refreshing…" : "Refresh"}
                            </button>
                        </div>

                        {!data.tasks.length ? (
                            <div className="customer-dashboard-empty transport-empty">
                                <h3>No transport records found</h3>
                                <p>
                                    {role === "Delivery Staff"
                                        ? "No tasks assigned to your account match this status."
                                        : "There are no transport records matching the selected status."}
                                </p>
                            </div>
                        ) : (
                            <div className="warranty-table-wrap transport-table-wrap">
                                <table className="warranty-table transport-table">
                                    <thead>
                                        <tr>
                                            <th>Task</th>
                                            <th>Device</th>
                                            {manager && <th>Customer</th>}
                                            {manager && <th>Delivery Staff</th>}
                                            <th>Requested</th>
                                            <th>Status</th>
                                            <th>Action</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {data.tasks.map((task) => (
                                            <TransportTaskCard
                                                key={`${task._id}:${task.__v}`}
                                                task={task}
                                                role={role}
                                                staff={data.staff}
                                                busy={busy}
                                                onAction={actOnTask}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="warranty-pagination transport-pagination">
                            <button
                                type="button"
                                className="warranty-pagination-button"
                                disabled={busy || loading || page === 1}
                                onClick={() =>
                                    setPage((value) =>
                                        Math.max(1, value - 1)
                                    )
                                }
                            >
                                Previous
                            </button>

                            <span>
                                Page {page} of {totalPages}
                            </span>

                            <button
                                type="button"
                                className="warranty-pagination-button"
                                disabled={
                                    busy || loading || page >= totalPages
                                }
                                onClick={() =>
                                    setPage((value) =>
                                        Math.min(totalPages, value + 1)
                                    )
                                }
                            >
                                Next
                            </button>
                        </div>
                    </section>
                )}
            </div>
        </main>
    );
}