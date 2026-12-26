import { useEffect, useRef, useState } from "react";
import API from "../../services/authService";

const PAGE_SIZE = 10;

function statusClass(status) {
    const map = {
        Reserved: "repair-status--submitted",
        Issued: "repair-status--in-progress",
        ReturnRequested: "repair-status--pending",
        AwaitingInspection: "repair-status--assessing",
        Returned: "repair-status--completed",
        Cancelled: "repair-status--cancelled",
    };

    return map[status] || "repair-status--submitted";
}

function formatDate(value) {
    return value ? new Date(value).toLocaleString() : "Not recorded";
}

function MyLoanAgreements({ token }) {
    const [agreements, setAgreements] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [reload, setReload] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [notice, setNotice] = useState("");
    const [busyId, setBusyId] = useState("");

    const actionController = useRef(null);

    useEffect(() => {
        return () => actionController.current?.abort();
    }, [token]);

    useEffect(() => {
        const controller = new AbortController();

        async function loadAgreements() {
            setLoading(true);
            setError("");

            try {
                const response = await API.get("/loan-agreements/mine", {
                    params: {
                        page,
                        limit: PAGE_SIZE,
                    },
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                    signal: controller.signal,
                });

                const data = response.data;

                if (!data.success) {
                    throw new Error(
                        data.message || "Unable to load your agreements."
                    );
                }

                if (!controller.signal.aborted) {
                    setAgreements(data.agreements);
                    setTotal(data.total);
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setError(
                        err.message || "Unable to connect to the server."
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadAgreements();
        return () => controller.abort();
    }, [token, page, reload]);

    async function handleReturnRequest(agreementId) {
        if (actionController.current) return;

        const controller = new AbortController();
        actionController.current = controller;

        setBusyId(agreementId);
        setActionError("");
        setNotice("");

        try {
            const response = await API.post(
                `/loan-agreements/${agreementId}/return-request`,
                {},
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                    signal: controller.signal,
                }
            );

            const data = response.data;

            if (!data.success) {
                throw new Error(
                    data.message || "Unable to request a return."
                );
            }

            if (!controller.signal.aborted) {
                setNotice(data.message);
                setReload((value) => value + 1);
            }
        } catch (err) {
            if (!controller.signal.aborted) {
                setActionError(
                    err.response?.data?.message ||
                    err.message ||
                    "Unable to connect to the server."
                );
            }
        } finally {
            if (!controller.signal.aborted) {
                setBusyId("");
            }

            if (actionController.current === controller) {
                actionController.current = null;
            }
        }
    }

    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <section className="repair-list-card f4-my-agreements">
            <div className="repair-list-heading">
                <div>
                    <h2>My Loan Agreements</h2>
                    <p>
                        Review your issued devices, due dates and return
                        progress.
                    </p>
                </div>

                <button
                    type="button"
                    className="repair-refresh-btn"
                    onClick={() => setReload((value) => value + 1)}
                    disabled={loading || Boolean(busyId)}
                >
                    Refresh
                </button>
            </div>

            {notice && (
                <div className="repair-alert f4-alert-success" role="status">
                    {notice}
                </div>
            )}

            {actionError && (
                <div className="repair-alert f4-alert-error" role="alert">
                    {actionError}
                </div>
            )}

            {loading ? (
                <div className="repair-empty">
                    <p>Loading your loan agreements...</p>
                </div>
            ) : error ? (
                <div className="repair-alert f4-alert-error" role="alert">
                    {error}
                </div>
            ) : agreements.length === 0 ? (
                <div className="repair-empty">
                    <h3>No loan agreements on this page</h3>
                    <p>
                        Loan agreements are created when your loan requests
                        are approved.
                    </p>
                </div>
            ) : (
                <div className="f4-record-list">
                    {agreements.map((agreement) => (
                        <article
                            className="f4-record-card"
                            key={agreement._id}
                        >
                            <div className="f4-record-card-header">
                                <div>
                                    <h3>
                                        {agreement.device?.name ||
                                            "Device no longer listed"}
                                    </h3>
                                    <span className="f4-table-secondary">
                                        {agreement.device?.deviceCode ||
                                            "Device code unavailable"}
                                    </span>
                                </div>

                                <div className="f4-status-group">
                                    <span
                                        className={`repair-status ${statusClass(
                                            agreement.status
                                        )}`}
                                    >
                                        {agreement.status}
                                    </span>

                                    {agreement.isOverdue && (
                                        <span className="repair-status repair-status--rejected">
                                            Overdue
                                        </span>
                                    )}

                                    {agreement.wasReturnedLate && (
                                        <span className="repair-status repair-status--pending">
                                            Returned late
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="f4-record-details">
                                <div>
                                    <span>Issued</span>
                                    <strong>
                                        {formatDate(agreement.issuedAt)}
                                    </strong>
                                </div>

                                <div>
                                    <span>Due date</span>
                                    <strong>
                                        {formatDate(agreement.dueDate)}
                                    </strong>
                                </div>

                                <div>
                                    <span>Received at centre</span>
                                    <strong>
                                        {formatDate(agreement.receivedAt)}
                                    </strong>
                                </div>
                            </div>

                            <div className="f4-record-note">
                                <span>Lending terms</span>
                                <p>{agreement.lendingTerms}</p>
                            </div>

                            {agreement.handoverCondition && (
                                <div className="f4-record-note">
                                    <span>Condition at handover</span>
                                    <p>
                                        {agreement.handoverCondition.condition}
                                    </p>
                                    <p>
                                        Accessories:{" "}
                                        {agreement.handoverCondition.accessories?.join(
                                            ", "
                                        ) || "None listed"}
                                    </p>
                                </div>
                            )}

                            {agreement.discrepancies && (
                                <div className="f4-record-note">
                                    <span>Inspection notes</span>
                                    <p>{agreement.discrepancies}</p>
                                </div>
                            )}

                            {agreement.status === "Issued" &&
                                !agreement.closedAt && (
                                    <div className="f4-record-actions">
                                        <button
                                            type="button"
                                            className="repair-primary-btn"
                                            onClick={() =>
                                                handleReturnRequest(
                                                    agreement._id
                                                )
                                            }
                                            disabled={Boolean(busyId)}
                                        >
                                            {busyId === agreement._id
                                                ? "Requesting..."
                                                : "Request return"}
                                        </button>
                                    </div>
                                )}
                        </article>
                    ))}
                </div>
            )}

            {!loading && !error && total > 0 && (
                <div className="f4-pagination">
                    <button
                        type="button"
                        className="repair-secondary-btn"
                        onClick={() => setPage((value) => value - 1)}
                        disabled={page === 1 || Boolean(busyId)}
                    >
                        Previous
                    </button>

                    <span>
                        Page {page} of {pageCount}
                    </span>

                    <button
                        type="button"
                        className="repair-secondary-btn"
                        onClick={() => setPage((value) => value + 1)}
                        disabled={
                            page * PAGE_SIZE >= total || Boolean(busyId)
                        }
                    >
                        Next
                    </button>
                </div>
            )}
        </section>
    );
}

export default MyLoanAgreements;