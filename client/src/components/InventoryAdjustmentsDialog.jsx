import { useEffect, useState } from "react";

function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
}

export default function InventoryAdjustmentsDialog({ api, onClose }) {
    const [status, setStatus] = useState("PENDING");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [adjustments, setAdjustments] = useState([]);
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [review, setReview] = useState(null);
    const [reviewReason, setReviewReason] = useState("");
    const [reviewError, setReviewError] = useState("");
    const [reviewSaving, setReviewSaving] = useState(false);
    const [reviewNeedsCheck, setReviewNeedsCheck] = useState(false);

    const canReview = Boolean(session?.permissions?.canReviewAdjustments);

    useEffect(() => {
        let active = true;
        Promise.all([
            api.listAdjustments({ ...(status ? { status } : {}), page, limit: 10 }),
            api.getSession(),
        ]).then(([data, sessionData]) => {
            if (!active) return;
            setAdjustments(data.adjustments);
            setPages(data.pagination.pages);
            setTotal(data.pagination.total);
            setSession(sessionData);
            setError("");
        }).catch((requestError) => {
            if (!active) return;
            setAdjustments([]);
            setPages(0);
            setTotal(0);
            setSession(null);
            setError(requestError.response?.data?.message || "Could not load adjustment requests.");
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [api, status, page, refresh]);

    const refreshRequests = () => {
        setLoading(true);
        setRefresh((current) => current + 1);
    };
    const closeList = () => {
        if (!reviewSaving && !review) onClose();
    };
    const openReview = (adjustment, decision) => {
        setReview({ adjustment, decision });
        setReviewReason("");
        setReviewError("");
        setReviewNeedsCheck(false);
        setSuccess("");
    };
    const closeReview = () => {
        if (reviewSaving) return;
        const shouldRefresh = reviewNeedsCheck;
        setReview(null);
        if (shouldRefresh) refreshRequests();
    };

    const submitReview = async (event) => {
        event.preventDefault();
        if (!review || reviewSaving || reviewNeedsCheck || !canReview) return;
        const reason = reviewReason.trim();
        if (!reason || reason.length > 1000) {
            setReviewError("Enter a review reason between 1 and 1000 characters.");
            return;
        }
        setReviewError("");
        setReviewSaving(true);
        try {
            await api.reviewAdjustment(review.adjustment._id, { decision: review.decision, reviewReason: reason });
        } catch (requestError) {
            const requestStatus = requestError.response?.status;
            if (!requestStatus || requestStatus >= 500 || requestStatus === 409) {
                setReviewNeedsCheck(true);
                setReviewError((requestError.response?.data?.message || "Could not confirm the review result.") + " Close this form to refresh the request list and check its status.");
            } else {
                setReviewError(requestError.response?.data?.message || "Could not review this request.");
            }
            setReviewSaving(false);
            return;
        }
        const approved = review.decision === "APPROVED";
        setReviewSaving(false);
        setReview(null);
        setSuccess(approved ? "Adjustment approved and stock updated." : "Adjustment rejected. Stock was unchanged.");
        refreshRequests();
    };

    return (
        <>
            <div className="inventory-modal-backdrop" onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeList();
            }}>
                <section className="inventory-modal inventory-modal--wide" role="dialog" aria-modal="true" aria-labelledby="adjustments-title">
                    <header className="inventory-modal-header">
                        <div>
                            <span className="repair-eyebrow">INVENTORY CONTROL</span>
                            <h2 id="adjustments-title">Stock Adjustment Requests</h2>
                            <p>Review submitted stock corrections and their current status.</p>
                        </div>
                        <button type="button" className="repair-modal-close" onClick={closeList} disabled={reviewSaving || Boolean(review)} aria-label="Close dialog">×</button>
                    </header>

                    <div className="inventory-modal-content">
                        <div className="inventory-adjustment-toolbar">
                            <label className="repair-field inventory-status-filter">
                                <span>Filter by status</span>
                                <select value={status} disabled={loading} onChange={(event) => { setLoading(true); setStatus(event.target.value); setPage(1); }}>
                                    <option value="PENDING">Pending</option>
                                    <option value="APPROVED">Approved</option>
                                    <option value="REJECTED">Rejected</option>
                                    <option value="">All statuses</option>
                                </select>
                            </label>
                            <button type="button" className="repair-secondary-btn inventory-refresh" disabled={loading} onClick={refreshRequests}>Refresh</button>
                        </div>

                        {success && <div className="repair-success" role="status">{success}</div>}
                        {loading ? (
                            <div className="inventory-loading" role="status"><span className="inventory-spinner" aria-hidden="true" /> Loading adjustment requests…</div>
                        ) : error ? (
                            <div className="repair-alert" role="alert">{error}</div>
                        ) : (
                            <>
                                <div className="inventory-adjustment-meta">
                                    <strong>{total} matching requests</strong>
                                    <span>Signed in as {session?.user?.fullName || "—"} · {session?.user?.role || "—"}</span>
                                    <small>Times shown in Bangladesh time.</small>
                                </div>
                                <div className="repair-table-wrapper inventory-adjustment-table-wrap">
                                    <table className="repair-table inventory-adjustment-table" aria-label="Stock adjustment requests">
                                        <thead><tr>
                                            <th>Date</th><th>Part</th><th>Direction</th><th>Quantity</th><th>Reason</th><th>Requested By</th><th>Status</th><th>Review</th>{canReview && <th>Actions</th>}
                                        </tr></thead>
                                        <tbody>
                                            {adjustments.map((adjustment) => {
                                                const requesterId = adjustment.requestedBy?._id || adjustment.requestedBy;
                                                const isOwnRequest = String(requesterId) === String(session?.user?._id);
                                                return <tr key={adjustment._id}>
                                                    <td data-label="Date" className="inventory-date-cell">{formatDate(adjustment.createdAt)}</td>
                                                    <td data-label="Part"><strong>{adjustment.part?.name || "Unavailable part"}</strong><small className="inventory-cell-subtext">{adjustment.part?.partCode || "—"}</small></td>
                                                    <td data-label="Direction">{adjustment.direction === "IN" ? "Increase" : "Decrease"}</td>
                                                    <td data-label="Quantity" className="inventory-number">{adjustment.quantity}</td>
                                                    <td data-label="Reason" className="inventory-adjustment-reason">{adjustment.reason}</td>
                                                    <td data-label="Requested By">{adjustment.requestedBy?.fullName || "—"}</td>
                                                    <td data-label="Status"><span className={`inventory-status inventory-status--${adjustment.status === "APPROVED" ? "in" : adjustment.status === "REJECTED" ? "out" : "low"}`}>{adjustment.status}</span></td>
                                                    <td data-label="Review" className="inventory-review-cell">{adjustment.status === "PENDING" ? "Awaiting manager review" : <><strong>{adjustment.reviewedBy?.fullName || "—"}</strong><small className="inventory-cell-subtext">{formatDate(adjustment.reviewedAt)}</small><span>{adjustment.reviewReason}</span></>}</td>
                                                    {canReview && <td data-label="Actions">{adjustment.status !== "PENDING" ? "Reviewed" : isOwnRequest ? "Cannot review own request" : <div className="inventory-review-actions"><button type="button" className="inventory-text-btn inventory-text-btn--approve" onClick={() => openReview(adjustment, "APPROVED")}>Approve</button><button type="button" className="inventory-text-btn inventory-text-btn--danger" onClick={() => openReview(adjustment, "REJECTED")}>Reject</button></div>}</td>}
                                                </tr>;
                                            })}
                                            {adjustments.length === 0 && <tr><td colSpan={canReview ? 9 : 8} className="inventory-empty-state">No adjustment requests match this status.</td></tr>}
                                        </tbody>
                                    </table>
                                </div>
                                {pages > 1 && <nav className="inventory-pagination" aria-label="Adjustment request pages">
                                    <button type="button" className="repair-secondary-btn" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((current) => current - 1); }}>Previous</button>
                                    <span>Page {page} of {pages}</span>
                                    <button type="button" className="repair-secondary-btn" disabled={page >= pages || loading} onClick={() => { setLoading(true); setPage((current) => current + 1); }}>Next</button>
                                </nav>}
                            </>
                        )}
                    </div>
                    <footer className="inventory-modal-footer inventory-modal-footer--end">
                        <button type="button" className="repair-secondary-btn" onClick={closeList} disabled={reviewSaving || Boolean(review)}>Close</button>
                    </footer>
                </section>
            </div>

            {review && <div className="inventory-modal-backdrop inventory-review-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeReview(); }}>
                <section className="inventory-modal" role="dialog" aria-modal="true" aria-labelledby="review-adjustment-title">
                    <header className="inventory-modal-header">
                        <div><span className="repair-eyebrow">MANAGER REVIEW</span><h2 id="review-adjustment-title">{review.decision === "APPROVED" ? "Approve Adjustment" : "Reject Adjustment"}</h2><p>Confirm your decision for this stock request.</p></div>
                        <button type="button" className="repair-modal-close" onClick={closeReview} disabled={reviewSaving} aria-label="Close review dialog">×</button>
                    </header>
                    <form onSubmit={submitReview}>
                        <div className="inventory-modal-content inventory-adjustment-form">
                            <div className="inventory-part-summary"><strong>{review.adjustment.part?.name || "Unavailable part"}</strong><span>{review.adjustment.direction === "IN" ? "Increase stock by " : "Decrease stock by "}{review.adjustment.quantity}</span></div>
                            <p className="inventory-review-request-reason"><strong>Request reason:</strong> {review.adjustment.reason}</p>
                            <div className={`inventory-notice ${review.decision === "APPROVED" ? "inventory-notice--warning" : "inventory-notice--info"}`}>
                                {review.decision === "APPROVED" ? "Approval immediately changes stock and records a stock movement. This request cannot be reviewed again." : "Rejection leaves stock unchanged. This request cannot be reviewed again."}
                            </div>
                            {reviewError && <div className="repair-alert" role="alert">{reviewError}</div>}
                            <label className="repair-field"><span>Review reason <i>*</i></span><textarea autoFocus required rows={4} maxLength={1000} value={reviewReason} disabled={reviewSaving || reviewNeedsCheck} onChange={(event) => setReviewReason(event.target.value)} /></label>
                        </div>
                        <footer className="inventory-modal-footer">
                            <button type="button" className="repair-secondary-btn" onClick={closeReview} disabled={reviewSaving}>{reviewNeedsCheck ? "Close" : "Cancel"}</button>
                            <button type="submit" className={`repair-primary-btn ${review.decision === "REJECTED" ? "inventory-review-reject" : ""}`} disabled={reviewSaving || reviewNeedsCheck}>{reviewSaving ? "Saving…" : review.decision === "APPROVED" ? "Confirm Approval" : "Confirm Rejection"}</button>
                        </footer>
                    </form>
                </section>
            </div>}
        </>
    );
}