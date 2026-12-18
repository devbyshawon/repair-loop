import { useEffect, useState } from "react";

function statusClass(status) {
    const map = {
        Pending: "repair-status--pending",
        Approved: "repair-status--approved",
        Rejected: "repair-status--rejected",
        Cancelled: "repair-status--cancelled",
    };

    return map[status] || "repair-status--submitted";
}

function MyLoanRequests({ token, refreshKey }) {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function loadRequests() {
            setLoading(true);
            setError("");

            try {
                const response = await fetch(
                    "http://localhost:5001/api/loan-requests/mine",
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                        signal: controller.signal,
                    }
                );

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(
                        data.message || "Unable to load your requests."
                    );
                }

                if (!controller.signal.aborted) {
                    setRequests(data.requests);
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

        loadRequests();
        return () => controller.abort();
    }, [token, refreshKey, reload]);

    return (
        <section className="repair-list-card f4-my-requests">
            <div className="repair-list-heading">
                <div>
                    <h2>My Loan Requests</h2>
                    <p>
                        Track the review status and decision details of your
                        submitted loan requests.
                    </p>
                </div>

                <button
                    type="button"
                    className="repair-refresh-btn"
                    onClick={() => setReload((value) => value + 1)}
                    disabled={loading}
                >
                    Refresh
                </button>
            </div>

            {loading ? (
                <div className="repair-empty">
                    <p>Loading your loan requests...</p>
                </div>
            ) : error ? (
                <div className="repair-alert f4-alert-error" role="alert">
                    {error}
                </div>
            ) : requests.length === 0 ? (
                <div className="repair-empty">
                    <h3>No loan requests yet</h3>
                    <p>
                        When you submit a request for an available device,
                        its status and decision will appear here.
                    </p>
                </div>
            ) : (
                <div className="f4-record-list">
                    {requests.map((request) => (
                        <article
                            className="f4-record-card"
                            key={request._id}
                        >
                            <div className="f4-record-card-header">
                                <div>
                                    <h3>
                                        {request.device?.name ||
                                            "Device no longer listed"}
                                    </h3>
                                    <span className="f4-table-secondary">
                                        {request.device?.deviceCode ||
                                            "Device code unavailable"}
                                    </span>
                                </div>

                                <span
                                    className={`repair-status ${statusClass(
                                        request.status
                                    )}`}
                                >
                                    {request.status}
                                </span>
                            </div>

                            <div className="f4-record-details">
                                <div>
                                    <span>Contact name</span>
                                    <strong>{request.contactName}</strong>
                                </div>

                                <div>
                                    <span>Contact phone</span>
                                    <strong>{request.contactPhone}</strong>
                                </div>

                                <div>
                                    <span>Submitted</span>
                                    <strong>
                                        {new Date(
                                            request.createdAt
                                        ).toLocaleString()}
                                    </strong>
                                </div>
                            </div>

                            {request.notes && (
                                <div className="f4-record-note">
                                    <span>Request notes</span>
                                    <p>{request.notes}</p>
                                </div>
                            )}

                            {request.decisionReason && (
                                <div className="f4-record-note">
                                    <span>Decision reason</span>
                                    <p>{request.decisionReason}</p>
                                </div>
                            )}
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}

export default MyLoanRequests;