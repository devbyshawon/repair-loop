import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import ReplenishmentActionDialog from "./ReplenishmentActionDialog";

import {
    formatReplenishmentDate,
    replenishmentError,
} from "../utils/replenishmentUtils";

function StatusBadge({ status }) {
    const normalized = String(status || "").toUpperCase();

    return (
        <span className={`replenishment-status replenishment-status-${normalized.toLowerCase()}`}>
            {normalized || "UNKNOWN"}
        </span>
    );
}

function AlertMessage({ type = "info", children, onClose }) {
    return (
        <div className={`replenishment-alert replenishment-alert-${type}`} role="status">
            <span>{children}</span>
            {onClose && (
                <button
                    type="button"
                    className="replenishment-alert-dismiss"
                    aria-label="Dismiss message"
                    onClick={onClose}
                >
                    ×
                </button>
            )}
        </div>
    );
}

function LoadingIndicator() {
    return (
        <div className="replenishment-loading">
            <span className="replenishment-spinner" />
        </div>
    );
}

function DetailItem({ label, value, normal = false }) {
    return (
        <div className="replenishment-detail-item">
            <span className="replenishment-detail-label">{label}</span>
            <span
                className={`replenishment-detail-value ${
                    normal ? "replenishment-detail-value-normal" : ""
                }`}
            >
                {value ?? "-"}
            </span>
        </div>
    );
}

function Metric({ label, value }) {
    return (
        <div className="replenishment-metric">
            <span className="replenishment-metric-label">{label}</span>
            <span className="replenishment-metric-value">{value}</span>
        </div>
    );
}

export default function ReplenishmentPlanDetailsDialog({
    api,
    planId,
    onClose,
    onChanged,
}) {
    const [context, setContext] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [revision, setRevision] = useState(0);
    const [action, setAction] = useState(null);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getPlan(planId),
            api.getPurchasing(planId),
            api.getSession(),
        ])
            .then(([planResult, purchasing, session]) => {
                if (!active) return;

                setContext({ plan: planResult.data, purchasing, session });
                setError("");
            })
            .catch((requestError) => {
                if (active) {
                    setContext(null);
                    setError(replenishmentError(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, planId, revision]);

    const refresh = () => {
        setLoading(true);
        setError("");
        setRevision((current) => current + 1);
    };

    const completed = (successMessage) => {
        setAction(null);
        setMessage(successMessage);
        refresh();
        onChanged();
    };

    const plan = context?.plan;
    const permissions = context?.session?.permissions;
    const creatorId = plan?.createdBy?._id || plan?.createdBy;
    const userId = context?.session?.user?.id;

    const canReview =
        permissions?.canReviewPlans &&
        plan?.status === "PENDING" &&
        String(creatorId) !== String(userId);

    const canPrepareOrder =
        permissions?.canPreparePlans &&
        plan?.status === "APPROVED" &&
        context?.purchasing?.items?.some(
            (item) => item.remainingQuantity > 0
        );

    return (
        <>
            <div
                className="replenishment-modal-backdrop"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
            >
                <section
                    className="replenishment-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="replenishment-details-title"
                >
                    <header className="replenishment-modal-header">
                        <div>
                            <p className="replenishment-modal-eyebrow">
                                Replenishment Management
                            </p>
                            <h2 id="replenishment-details-title">
                                Restocking Plan Details
                            </h2>
                        </div>

                        <button
                            type="button"
                            className="replenishment-modal-close"
                            aria-label="Close plan details"
                            onClick={onClose}
                        >
                            ×
                        </button>
                    </header>

                    <div className="replenishment-modal-body">
                        {message && (
                            <AlertMessage type="success" onClose={() => setMessage("")}>
                                {message}
                            </AlertMessage>
                        )}

                        {error && <AlertMessage type="error">{error}</AlertMessage>}

                        {loading ? (
                            <LoadingIndicator />
                        ) : plan ? (
                            <>
                                <section className="replenishment-detail-section">
                                    <div className="replenishment-detail-overview">
                                        <div className="replenishment-overview-top">
                                            <span className="replenishment-plan-number">
                                                {plan.planNumber}
                                            </span>
                                            <StatusBadge status={plan.status} />
                                        </div>

                                        <h3 className="replenishment-plan-title">
                                            {plan.title}
                                        </h3>

                                        <hr className="replenishment-detail-divider" />

                                        <div className="replenishment-detail-grid">
                                            <DetailItem
                                                label="Created By"
                                                value={plan.createdBy?.fullName || "-"}
                                            />
                                            <DetailItem
                                                label="Created Date"
                                                value={formatReplenishmentDate(plan.createdAt)}
                                            />
                                        </div>

                                        {plan.note && (
                                            <>
                                                <hr className="replenishment-detail-divider" />
                                                <DetailItem label="Notes" value={plan.note} normal />
                                            </>
                                        )}
                                    </div>
                                </section>

                                <AlertMessage type="info">
                                    These are the stock and purchasing figures
                                    saved when the plan was created. Repair
                                    usage covers the preceding 30 days. Times
                                    are shown in Bangladesh time.
                                </AlertMessage>

                                <section className="replenishment-detail-section">
                                    <h3 className="replenishment-section-heading">
                                        Usage Snapshot
                                    </h3>
                                    <p className="replenishment-section-description">
                                        The inventory and usage reference period
                                        used to calculate this restocking plan.
                                    </p>

                                    <div className="replenishment-detail-grid">
                                        <DetailItem
                                            label="Usage From"
                                            value={formatReplenishmentDate(plan.usageFrom)}
                                        />
                                        <DetailItem
                                            label="Snapshot Date"
                                            value={formatReplenishmentDate(plan.snapshotAt)}
                                        />
                                    </div>
                                </section>

                                <section className="replenishment-detail-section">
                                    <h3 className="replenishment-section-heading">
                                        Planned Parts
                                    </h3>
                                    <p className="replenishment-section-description">
                                        Inventory levels, recent repair usage,
                                        and the final planned quantity for each part.
                                    </p>

                                    <div className="replenishment-part-list">
                                        {plan.items.map((item) => (
                                            <article
                                                className="replenishment-part-card"
                                                key={item._id}
                                            >
                                                <h4>{item.partName}</h4>
                                                <p className="replenishment-part-code">
                                                    Part code: {item.partCode}
                                                </p>

                                                <div className="replenishment-metric-grid">
                                                    <Metric label="Target" value={item.targetLevel} />
                                                    <Metric label="Available" value={item.availableQuantity} />
                                                    <Metric label="Already Ordered" value={item.alreadyOrderedQuantity} />
                                                    <Metric label="Repair Usage" value={item.recentConsumption} />
                                                    <Metric label="Suggested" value={item.suggestedQuantity} />
                                                    <Metric label="Planned" value={item.plannedQuantity} />
                                                </div>

                                                {item.adjustmentReason && (
                                                    <div className="replenishment-reason">
                                                        <span className="replenishment-detail-label">
                                                            Adjustment Reason
                                                        </span>
                                                        <p>{item.adjustmentReason}</p>
                                                    </div>
                                                )}
                                            </article>
                                        ))}
                                    </div>
                                </section>

                                {plan.status !== "PENDING" && (
                                    <section className="replenishment-detail-section">
                                        <h3 className="replenishment-section-heading">
                                            Manager Decision
                                        </h3>
                                        <p className="replenishment-section-description">
                                            The recorded review decision for this plan.
                                        </p>

                                        <div className="replenishment-detail-grid">
                                            <DetailItem
                                                label="Decision"
                                                value={<StatusBadge status={plan.status} />}
                                            />
                                            <DetailItem
                                                label="Reviewed By"
                                                value={plan.reviewedBy?.fullName || "-"}
                                            />
                                            <DetailItem
                                                label="Review Date"
                                                value={formatReplenishmentDate(plan.reviewedAt)}
                                            />
                                            <DetailItem
                                                label="Review Reason"
                                                value={plan.reviewReason || "-"}
                                                normal
                                            />
                                        </div>
                                    </section>
                                )}

                                {(canReview || canPrepareOrder) && (
                                    <section className="replenishment-detail-section">
                                        <h3 className="replenishment-section-heading">
                                            Available Actions
                                        </h3>
                                        <p className="replenishment-section-description">
                                            Actions available under your current
                                            permissions and this plan's status.
                                        </p>

                                        <div className="replenishment-inline-actions">
                                            {canReview && (
                                                <button
                                                    type="button"
                                                    className="replenishment-primary-btn"
                                                    onClick={() => setAction("review")}
                                                >
                                                    Review Plan
                                                </button>
                                            )}

                                            {canPrepareOrder && (
                                                <button
                                                    type="button"
                                                    className="replenishment-primary-btn"
                                                    onClick={() => setAction("order")}
                                                >
                                                    Prepare Purchase Order
                                                </button>
                                            )}
                                        </div>
                                    </section>
                                )}

                                <section className="replenishment-detail-section">
                                    <h3 className="replenishment-section-heading">
                                        Purchase Order Allocation
                                    </h3>
                                    <p className="replenishment-section-description">
                                        Quantities already allocated against
                                        this plan's planned amounts.
                                    </p>

                                    <div className="replenishment-allocation-list">
                                        {context.purchasing.items.map((item) => (
                                            <article
                                                className="replenishment-allocation-card"
                                                key={item.itemId}
                                            >
                                                <h4>{item.partName}</h4>
                                                <div className="replenishment-allocation-values">
                                                    Planned: {item.plannedQuantity}
                                                    {" | Allocated: "}
                                                    {item.allocatedQuantity}
                                                    {" | Remaining: "}
                                                    {item.remainingQuantity}
                                                </div>
                                            </article>
                                        ))}
                                    </div>

                                    <p className="replenishment-section-description">
                                        Pending and approved orders use the plan
                                        allowance. Rejected orders and cancelled
                                        quantities release it. Received units
                                        remain allocated to this plan.
                                    </p>
                                </section>

                                <section className="replenishment-detail-section replenishment-linked-section">
                                    <h3 className="replenishment-section-heading">
                                        Linked Purchase Orders
                                    </h3>
                                    <p className="replenishment-section-description">
                                        Purchase orders prepared using this restocking plan.
                                    </p>

                                    {context.purchasing.orders.length === 0 ? (
                                        <p className="replenishment-empty-note">
                                            No purchase orders have been
                                            prepared from this plan.
                                        </p>
                                    ) : (
                                        <div className="replenishment-order-list">
                                            {context.purchasing.orders.map((order) => (
                                                <article
                                                    className="replenishment-order-card"
                                                    key={order._id}
                                                >
                                                    <strong className="replenishment-order-number">
                                                        {order.orderNumber}
                                                    </strong>

                                                    <div className="replenishment-order-line">
                                                        Quantity: {order.orderedQuantity}
                                                        {" | Approval: "}
                                                        {order.approvalStatus}
                                                        {" | Email: "}
                                                        {order.emailStatus}
                                                    </div>

                                                    <div className="replenishment-order-line">
                                                        Accepted: {order.acceptedQuantity}
                                                        {" | Cancelled: "}
                                                        {order.cancelledQuantity}
                                                    </div>

                                                    <div className="replenishment-order-muted">
                                                        Created by: {order.createdBy?.fullName || "-"}
                                                        {" | "}
                                                        {formatReplenishmentDate(order.createdAt)}
                                                    </div>
                                                </article>
                                            ))}
                                        </div>
                                    )}

                                    <div className="replenishment-inline-actions">
                                        <Link to="/purchase-orders" className="replenishment-link-btn">
                                            Open Purchase Orders
                                        </Link>
                                    </div>
                                </section>
                            </>
                        ) : null}
                    </div>

                    <footer className="replenishment-modal-footer">
                        <button
                            type="button"
                            className="replenishment-secondary-btn"
                            disabled={loading}
                            onClick={refresh}
                        >
                            Refresh
                        </button>

                        <button
                            type="button"
                            className="replenishment-secondary-btn"
                            onClick={onClose}
                        >
                            Close
                        </button>
                    </footer>
                </section>
            </div>

            {action && (
                <ReplenishmentActionDialog
                    api={api}
                    planId={planId}
                    action={action}
                    onClose={() => setAction(null)}
                    onCompleted={completed}
                />
            )}
        </>
    );
}