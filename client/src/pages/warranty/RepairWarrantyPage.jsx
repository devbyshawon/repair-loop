import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import API from "../../services/authService";
import { clearSession, getSession } from "../../utils/authSession";
import WarrantyRequestForm from "../../features/warranty/WarrantyRequestForm";
import WarrantyClaimCard from "../../features/warranty/WarrantyClaimCard";

import "../../styles/repair-warranty.css";

const empty = {
    claims: [],
    total: 0,
    options: [],
    optionsTotal: 0,
};

const errorText = (error) =>
    error.response?.data?.message ||
    "Could not reach the server. Check the backend connection and retry.";

const statusOptions = [
    "All",
    "Submitted",
    "FollowUp",
    "Resolved",
    "Closed",
    "Withdrawn",
];

export default function RepairWarrantyPage() {
    const navigate = useNavigate();
    const session = getSession();

    const role = session?.user?.role;
    const userId = session?.user?.id;

    const [page, setPage] = useState(1);
    const [optionsPage, setOptionsPage] = useState(1);
    const [status, setStatus] = useState("All");
    const [reload, setReload] = useState(0);

    const [data, setData] = useState({
        ...empty,
        key: "",
        error: "",
    });

    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const key = `${userId}:${role}:${page}:${optionsPage}:${status}:${reload}`;
    const loading = data.key !== key;

    const onAuthError = useCallback((error) => {
        if (error.response?.status === 401) {
            clearSession();
            navigate("/login", { replace: true });
        }

        if (error.response?.status === 403) {
            setNotice({
                severity: "error",
                text: errorText(error),
            });
        }
    }, [navigate]);

    useEffect(() => {
        const controller = new AbortController();

        async function load() {
            try {
                const config = { signal: controller.signal };

                const [history, options] = await Promise.all([
                    API.get("/warranty-claims", {
                        ...config,
                        params: { page, limit: 10, status },
                    }),

                    role === "Customer"
                        ? API.get("/warranty-claims/options", {
                            ...config,
                            params: { page: optionsPage, limit: 10 },
                        })
                        : Promise.resolve({
                            data: { options: [], total: 0 },
                        }),
                ]);

                if (controller.signal.aborted) return;

                const last = Math.max(
                    1,
                    Math.ceil(history.data.total / 10)
                );

                const optionsLast = Math.max(
                    1,
                    Math.ceil(options.data.total / 10)
                );

                if (page > last) {
                    setPage(last);
                    return;
                }

                if (optionsPage > optionsLast) {
                    setOptionsPage(optionsLast);
                    return;
                }

                setData({
                    key,
                    claims: history.data.claims,
                    total: history.data.total,
                    options: options.data.options,
                    optionsTotal: options.data.total,
                    error: "",
                });
            } catch (error) {
                if (controller.signal.aborted) return;

                onAuthError(error);

                setData({
                    ...empty,
                    key,
                    error: errorText(error),
                });
            }
        }

        load();

        return () => controller.abort();
    }, [
        key,
        page,
        optionsPage,
        status,
        role,
        onAuthError,
    ]);

    async function mutate(run, message) {
        setBusy(true);
        setNotice(null);

        try {
            await run();

            setNotice({
                severity: "success",
                text: message,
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

            return {
                ok: false,
                message,
            };
        } finally {
            setBusy(false);
        }
    }

    const create = (form) =>
        mutate(
            () =>
                API.post("/warranty-claims", form, {
                    headers: {
                        "Content-Type": undefined,
                    },
                }),
            "Warranty claim submitted with evidence. Staff will review coverage."
        );

    const action = (claim, type, fields) =>
        mutate(
            () =>
                API.post(
                    `/warranty-claims/${claim._id}/${type}`,
                    {
                        expectedVersion: claim.__v,
                        ...fields,
                    }
                ),
            type === "review"
                ? "Coverage decision saved and linked follow-up request created."
                : type === "withdraw"
                    ? "Claim withdrawn; its history is retained."
                    : "Final claim outcome recorded from the saved follow-up repair."
        );

    const refresh = () => {
        setNotice(null);
        setReload((value) => value + 1);
    };

    const title =
        role === "Customer"
            ? "My Warranty Claims"
            : role === "Technician"
                ? "Assigned Warranty Claims"
                : "Warranty Claim Management";

    return (
        <main className="warranty-page">
            <div className="warranty-page-inner">

                {/* Page header */}
                <header className="warranty-page-header">
                    <div className="warranty-page-heading">
                        <h1>Repair Warranty</h1>
                        <p>
                            Manage warranty claims, coverage decisions and
                            follow-up repair progress.
                        </p>
                    </div>

                    <div className="warranty-header-actions">
                        <Link
                            to="/repairs/intake"
                            className="warranty-primary-action"
                        >
                            Repair Cases
                        </Link>
                    </div>
                </header>

                {notice && (
                    <div className={`warranty-alert warranty-alert-${notice.severity}`}>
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

                {/* Main claims table */}
                <section className="customer-panel warranty-claims-panel">
                    <div className="customer-panel-heading">
                        <div>
                            <h2>{title}</h2>
                            <p>
                                Review claim information, warranty coverage
                                and follow-up activity.
                            </p>
                        </div>

                        <span className="warranty-total-count">
                            {data.total} claim(s)
                        </span>
                    </div>

                    <div className="warranty-claims-toolbar">
                      <label className="warranty-field">
                          <span>Claim Status</span>

                          <select
                              value={status}
                              disabled={busy}
                              onChange={(event) => {
                                  setStatus(event.target.value);
                                  setPage(1);
                              }}
                          >
                              {statusOptions.map((value) => (
                                  <option key={value} value={value}>
                                      {value === "FollowUp" ? "Follow-up" : value}
                                  </option>
                              ))}
                          </select>
                      </label>

                      <button
                          type="button"
                          className="manager-refresh-button"
                          onClick={refresh}
                          disabled={busy || loading}
                      >
                          {loading ? "Refreshing…" : "Refresh"}
                      </button>
                  </div>

                    {loading && (
                        <div className="warranty-loading">
                            <span className="warranty-loader" />
                            Loading warranty records…
                        </div>
                    )}

                    {!loading && data.error && (
                        <div className="warranty-alert warranty-alert-error">
                            {data.error}
                        </div>
                    )}

                    {!loading && !data.error && (
                        <>
                            {data.claims.length === 0 ? (
                                <div className="customer-dashboard-empty">
                                    <h3>No warranty claims found</h3>
                                    <p>
                                        No claims match the selected status.
                                    </p>
                                </div>
                            ) : (
                                <div className="warranty-table-wrap">
                                    <table className="warranty-table">
                                        <thead>
                                            <tr>
                                                <th>Claim ID</th>
                                                <th>Original Case</th>
                                                <th>Device</th>
                                                <th>Claim Status</th>
                                                <th>Coverage</th>
                                                <th>Submitted</th>
                                                <th>Action</th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {data.claims.map((claim) => (
                                                <WarrantyClaimCard
                                                    key={`${claim._id}:${claim.__v}`}
                                                    claim={claim}
                                                    role={role}
                                                    busy={busy}
                                                    onAction={action}
                                                    onAuthError={onAuthError}
                                                />
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {/* Pagination */}
                            <div className="warranty-pagination">
                                <button
                                    type="button"
                                    className="warranty-pagination-button"
                                    disabled={busy || page === 1}
                                    onClick={() => setPage((value) => value - 1)}
                                >
                                    Previous
                                </button>

                                <span>
                                    Page {page} of{" "}
                                    {Math.max(1, Math.ceil(data.total / 10))}
                                </span>

                                <button
                                    type="button"
                                    className="warranty-pagination-button"
                                    disabled={busy || page * 10 >= data.total}
                                    onClick={() => setPage((value) => value + 1)}
                                >
                                    Next
                                </button>
                            </div>
                        </>
                    )}
                </section>

                {/* Customer claim submission */}
                {!loading && !data.error && role === "Customer" && (
                    <WarrantyRequestForm
                        options={data.options}
                        optionsPage={optionsPage}
                        optionsTotal={data.optionsTotal}
                        onOptionsPage={setOptionsPage}
                        busy={busy}
                        onCreate={create}
                    />
                )}
            </div>
        </main>
    );
}