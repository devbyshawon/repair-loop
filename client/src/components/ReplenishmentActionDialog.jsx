import { useEffect, useRef, useState } from "react";

import {
    formatReplenishmentDate,
    parseReplenishmentQuantity,
    replenishmentError,
    replenishmentOutcomeUncertain,
} from "../utils/replenishmentUtils";

const formatBdt = (minorAmount) => {
    if (!Number.isSafeInteger(minorAmount)) {
        return "—";
    }

    return new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(minorAmount / 100);
};

const normalizeText = (value) =>
    typeof value === "string" ? value.trim().toLowerCase() : "";

function AlertMessage({ type = "info", children }) {
    return (
        <div
            className={`replenishment-alert replenishment-alert-${type}`}
            role="status"
        >
            <span>{children}</span>
        </div>
    );
}

function LoadingIndicator() {
    return (
        <div className="replenishment-loading">
            <span className="replenishment-spinner replenishment-spinner-small" />
        </div>
    );
}

function FormField({ id, label, required = false, hint, children }) {
    return (
        <div className="replenishment-field">
            <label htmlFor={id}>
                {label}
                {required && <span aria-hidden="true"> *</span>}
            </label>
            {children}
            {hint && <span className="replenishment-field-hint">{hint}</span>}
        </div>
    );
}

export default function ReplenishmentActionDialog({
    api,
    planId,
    action,
    onClose,
    onCompleted,
}) {
    const isReview = action === "review";

    const [loading, setLoading] = useState(true);
    const [context, setContext] = useState(null);
    const [offers, setOffers] = useState([]);
    const [itemId, setItemId] = useState("");
    const [offerReference, setOfferReference] = useState("");
    const [quantityText, setQuantityText] = useState("1");
    const [decision, setDecision] = useState("APPROVED");
    const [reviewReason, setReviewReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());

    const inFlight = useRef(false);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getPlan(planId),
            api.getSession(),
            api.getPurchasing(planId),
        ])
            .then(async ([planResult, session, purchasing]) => {
                let loadedOffers = [];

                if (!isReview && session.permissions?.canPreparePlans) {
                    const result = await api.getOffers();
                    loadedOffers = result.data || [];
                }

                if (!active) return;

                setContext({
                    plan: planResult.data,
                    session,
                    purchasing,
                });
                setOffers(loadedOffers);
            })
            .catch((requestError) => {
                if (active) {
                    setError(replenishmentError(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, planId, isReview]);

    const plan = context?.plan;
    const permissions = context?.session?.permissions;
    const creatorId = plan?.createdBy?._id || plan?.createdBy;
    const currentUserId = context?.session?.user?.id;

    const canReview =
        permissions?.canReviewPlans &&
        plan?.status === "PENDING" &&
        String(creatorId) !== String(currentUserId);

    const canOrder =
        permissions?.canPreparePlans && plan?.status === "APPROVED";

    const availableItems =
        context?.purchasing?.items?.filter((item) => item.remainingQuantity > 0) ||
        [];

    const selectedItem = availableItems.find((item) => item.itemId === itemId);

    const matchingOffers = selectedItem
        ? offers.filter(
              (offer) =>
                  Boolean(offer.part?._id) &&
                  String(offer.part._id) === String(selectedItem.partId)
          )
        : [];

    const potentialUnlinkedOffers = selectedItem
        ? offers.filter((offer) => {
              if (offer.part?._id) return false;
              const codeMatch =
                  normalizeText(offer.specificationCode) &&
                  normalizeText(offer.specificationCode) ===
                      normalizeText(selectedItem.partCode);
              const nameMatch =
                  normalizeText(offer.partName) &&
                  normalizeText(offer.partName) ===
                      normalizeText(selectedItem.partName);
              return codeMatch || nameMatch;
          })
        : [];

    const selectedOffer = matchingOffers.find(
        (offer) => offer.reference === offerReference
    );

    const offerRemainingQuantity = selectedOffer
        ? Math.min(
              selectedOffer.offeredQuantity,
              selectedOffer.remainingQuantity ?? selectedOffer.offeredQuantity
          )
        : 0;

    const maxOrderQuantity =
        selectedItem && selectedOffer
            ? Math.min(selectedItem.remainingQuantity, offerRemainingQuantity)
            : 0;

    const quantity = parseReplenishmentQuantity(quantityText);

    const totalMinor =
        selectedOffer && quantity !== null
            ? quantity * selectedOffer.unitCostMinor +
              selectedOffer.deliveryChargeMinor
            : null;

    const validOrder =
        canOrder &&
        selectedItem &&
        selectedOffer &&
        maxOrderQuantity > 0 &&
        quantity !== null &&
        quantity > 0 &&
        quantity <= maxOrderQuantity &&
        Number.isSafeInteger(totalMinor) &&
        totalMinor >= 0;

    const validReview = canReview && Boolean(reviewReason.trim());
    const disabled = loading || saving || locked;

    const submit = async () => {
        if (
            inFlight.current ||
            disabled ||
            !(isReview ? validReview : validOrder)
        ) {
            return;
        }

        inFlight.current = true;
        setSaving(true);
        setError("");

        try {
            if (isReview) {
                await api.reviewPlan(planId, {
                    decision,
                    reviewReason: reviewReason.trim(),
                });

                onCompleted(
                    decision === "APPROVED"
                        ? "Restocking plan approved."
                        : "Restocking plan rejected."
                );
            } else {
                const result = await api.createOrder(planId, itemId, {
                    offerReference,
                    orderedQuantity: quantity,
                    operationKey,
                });

                onCompleted(
                    `Purchase order ${result.data.orderNumber} prepared. Continue its approval in Purchase Orders.`
                );
            }
        } catch (requestError) {
            setError(replenishmentError(requestError));

            if (replenishmentOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            inFlight.current = false;
            setSaving(false);
        }
    };

    const offerOptionLabel = (offer) => {
        const remaining = Math.min(
            offer.offeredQuantity,
            offer.remainingQuantity ?? offer.offeredQuantity
        );
        const code = offer.specificationCode || offer.part?.partCode || "";
        const sourceTag = offer.source === "DEMO" ? " [Demo]" : "";
        const statusTag =
            remaining <= 0 ? "Fully ordered" : `${remaining} rem.`;

        return `${offer.supplierName}${code ? ` — ${code}` : ""} | ${statusTag} | ${formatBdt(offer.unitCostMinor)}/unit${sourceTag}`;
    };

    return (
        <div
            className="replenishment-action-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) {
                    onClose();
                }
            }}
        >
            <section
                className="replenishment-action-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="replenishment-action-title"
            >
                <header className="replenishment-modal-header">
                    <div>
                        <p className="replenishment-modal-eyebrow">
                            Replenishment Management
                        </p>
                        <h2 id="replenishment-action-title">
                            {isReview
                                ? "Review Restocking Plan"
                                : "Prepare Purchase Order"}
                        </h2>
                    </div>

                    <button
                        type="button"
                        className="replenishment-modal-close"
                        aria-label="Close dialog"
                        disabled={saving}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </header>

                <div className="replenishment-modal-body">
                    {loading && <LoadingIndicator />}

                    {error && <AlertMessage type="error">{error}</AlertMessage>}

                    {locked && (
                        <AlertMessage type="warning">
                            Close this form and refresh the plan details. Check
                            the recorded decision or linked orders before trying
                            again.
                        </AlertMessage>
                    )}

                    {plan && (
                        <>
                            <div className="replenishment-action-summary">
                                <strong>{plan.planNumber}</strong>
                                <p>{plan.title}</p>
                            </div>

                            {isReview ? (
                                <>
                                    <AlertMessage
                                        type={canReview ? "info" : "warning"}
                                    >
                                        {canReview
                                            ? "Review the plan quantities before recording your decision. Approval does not place an order or change stock."
                                            : "You cannot review this plan. It must be pending and created by another user."}
                                    </AlertMessage>

                                    <section className="replenishment-form-section">
                                        <h3>Review Decision</h3>

                                        <FormField
                                            id="replenishment-review-decision"
                                            label="Decision"
                                            required
                                        >
                                            <select
                                                id="replenishment-review-decision"
                                                value={decision}
                                                disabled={disabled || !canReview}
                                                onChange={(event) =>
                                                    setDecision(event.target.value)
                                                }
                                            >
                                                <option value="APPROVED">
                                                    Approve
                                                </option>
                                                <option value="REJECTED">
                                                    Reject
                                                </option>
                                            </select>
                                        </FormField>

                                        <FormField
                                            id="replenishment-review-reason"
                                            label="Review Reason"
                                            required
                                            hint={`${reviewReason.length}/1000 characters`}
                                        >
                                            <textarea
                                                id="replenishment-review-reason"
                                                rows={4}
                                                maxLength={1000}
                                                value={reviewReason}
                                                disabled={disabled || !canReview}
                                                onChange={(event) =>
                                                    setReviewReason(
                                                        event.target.value
                                                    )
                                                }
                                                placeholder="Enter the reason for your decision..."
                                            />
                                        </FormField>
                                    </section>
                                </>
                            ) : (
                                <>
                                    <AlertMessage
                                        type={canOrder ? "info" : "warning"}
                                    >
                                        {canOrder
                                            ? "Prepare one order using a selected supplier offer. The order will still require F6 Manager approval. No email is sent here."
                                            : "Only an approved plan can be used to prepare orders by authorised staff."}
                                    </AlertMessage>

                                    {canOrder && availableItems.length === 0 && (
                                        <AlertMessage type="info">
                                            All planned quantities are already
                                            allocated to orders.
                                        </AlertMessage>
                                    )}

                                    <section className="replenishment-form-section">
                                        <h3>Purchase Order Information</h3>

                                        <FormField
                                            id="replenishment-plan-item"
                                            label="Plan Item"
                                            required
                                        >
                                            <select
                                                id="replenishment-plan-item"
                                                value={itemId}
                                                disabled={disabled || !canOrder}
                                                onChange={(event) => {
                                                    setItemId(event.target.value);
                                                    setOfferReference("");
                                                    setQuantityText("1");
                                                }}
                                            >
                                                <option value="">
                                                    Select a part
                                                </option>

                                                {availableItems.map((item) => (
                                                    <option
                                                        key={item.itemId}
                                                        value={item.itemId}
                                                    >
                                                        {item.partName} (
                                                        {item.partCode}) —
                                                        remaining:{" "}
                                                        {item.remainingQuantity}
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>

                                        <FormField
                                            id="replenishment-supplier-offer"
                                            label="Selected Supplier Offer"
                                            required
                                        >
                                            <select
                                                id="replenishment-supplier-offer"
                                                value={offerReference}
                                                disabled={
                                                    disabled ||
                                                    !canOrder ||
                                                    !selectedItem
                                                }
                                                onChange={(event) => {
                                                    const nextRef =
                                                        event.target.value;
                                                    const nextOffer =
                                                        matchingOffers.find(
                                                            (offer) =>
                                                                offer.reference ===
                                                                nextRef
                                                        );
                                                    const nextRemaining = nextOffer
                                                        ? Math.min(
                                                              selectedItem.remainingQuantity,
                                                              nextOffer.offeredQuantity,
                                                              nextOffer.remainingQuantity ??
                                                                  nextOffer.offeredQuantity
                                                          )
                                                        : 0;
                                                    setOfferReference(nextRef);
                                                    setQuantityText(
                                                        nextRemaining > 0
                                                            ? "1"
                                                            : "0"
                                                    );
                                                }}
                                            >
                                                <option value="">
                                                    Select an offer
                                                </option>

                                                {matchingOffers.map((offer) => (
                                                    <option
                                                        key={offer.reference}
                                                        value={offer.reference}
                                                    >
                                                        {offerOptionLabel(offer)}
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>

                                        {selectedItem &&
                                            matchingOffers.length === 0 &&
                                            potentialUnlinkedOffers.length > 0 && (
                                                <AlertMessage type="warning">
                                                    Found selected offer from{" "}
                                                    <strong>
                                                        {
                                                            potentialUnlinkedOffers[0]
                                                                .supplierName
                                                        }
                                                    </strong>{" "}
                                                    (
                                                    {potentialUnlinkedOffers[0]
                                                        .specificationCode ||
                                                        "no code"}
                                                    ), but it is not linked to
                                                    this inventory part (
                                                    {
                                                        potentialUnlinkedOffers[0]
                                                            .partMatchMethod
                                                    }
                                                    ). Link it in Supplier
                                                    Quotation Comparison first.
                                                </AlertMessage>
                                            )}

                                        {selectedItem &&
                                            matchingOffers.length === 0 &&
                                            potentialUnlinkedOffers.length ===
                                                0 && (
                                                <AlertMessage type="warning">
                                                    No selected supplier offer is
                                                    available for this part.
                                                    Complete supplier comparison
                                                    and selection first.
                                                </AlertMessage>
                                            )}

                                        {selectedOffer &&
                                            offerRemainingQuantity <= 0 && (
                                                <AlertMessage type="warning">
                                                    This selected supplier offer
                                                    has no remaining requirement
                                                    allowance left.
                                                </AlertMessage>
                                            )}

                                        {selectedOffer &&
                                            selectedOffer.source === "F3" &&
                                            selectedOffer.partMatchMethod !==
                                                "EXPLICIT" && (
                                                <AlertMessage type="info">
                                                    Matched to{" "}
                                                    <strong>
                                                        {
                                                            selectedOffer.part
                                                                .partCode
                                                        }
                                                    </strong>{" "}
                                                    via fallback matching (
                                                    {
                                                        selectedOffer.partMatchMethod
                                                    }
                                                    ). Explicit linking is
                                                    recommended in Supplier
                                                    Quotation Comparison.
                                                </AlertMessage>
                                            )}

                                        <FormField
                                            id="replenishment-order-quantity"
                                            label="Order Quantity"
                                            required
                                            hint={
                                                selectedOffer
                                                    ? `Plan remaining: ${selectedItem.remainingQuantity} · Offer remaining: ${offerRemainingQuantity}`
                                                    : selectedItem
                                                      ? `Plan allowance: ${selectedItem.remainingQuantity}`
                                                      : "Select a plan item."
                                            }
                                        >
                                            <input
                                                id="replenishment-order-quantity"
                                                type="text"
                                                inputMode="numeric"
                                                value={quantityText}
                                                disabled={
                                                    disabled ||
                                                    !canOrder ||
                                                    !selectedOffer ||
                                                    maxOrderQuantity <= 0
                                                }
                                                onChange={(event) =>
                                                    setQuantityText(
                                                        event.target.value
                                                    )
                                                }
                                            />
                                        </FormField>
                                    </section>

                                    {selectedOffer && (
                                        <section className="replenishment-form-section">
                                            <h3>Supplier Offer Summary</h3>

                                            <div>
                                                <span className="replenishment-detail-label">
                                                    Source
                                                </span>
                                                <span className="replenishment-detail-value">
                                                    {selectedOffer.source === "F3"
                                                        ? "Supplier Comparison (F3)"
                                                        : "Demo Fixture"}
                                                </span>
                                            </div>

                                            <div>
                                                <span className="replenishment-detail-label">
                                                    Specification Code
                                                </span>
                                                <span className="replenishment-detail-value">
                                                    {selectedOffer.specificationCode ||
                                                        "—"}
                                                </span>
                                            </div>

                                            <div>
                                                <span className="replenishment-detail-label">
                                                    Specification
                                                </span>
                                                <span className="replenishment-detail-value">
                                                    {selectedOffer.specification}
                                                </span>
                                            </div>

                                            <div>
                                                <span className="replenishment-detail-label">
                                                    Unit Price / Delivery
                                                </span>
                                                <span className="replenishment-detail-value">
                                                    {formatBdt(
                                                        selectedOffer.unitCostMinor
                                                    )}{" "}
                                                    /{" "}
                                                    {formatBdt(
                                                        selectedOffer.deliveryChargeMinor
                                                    )}
                                                </span>
                                            </div>

                                            <div>
                                                <span className="replenishment-detail-label">
                                                    Expected Delivery
                                                </span>
                                                <span className="replenishment-detail-value">
                                                    {formatReplenishmentDate(
                                                        selectedOffer.expectedDeliveryDate
                                                    )}
                                                </span>
                                            </div>

                                            <div>
                                                <span className="replenishment-detail-label">
                                                    Supplier Warranty
                                                </span>
                                                <span className="replenishment-detail-value">
                                                    {selectedOffer.warrantyTerms}
                                                </span>
                                            </div>

                                            {Number.isSafeInteger(totalMinor) &&
                                                totalMinor >= 0 && (
                                                    <div className="replenishment-offer-total">
                                                        <span className="replenishment-detail-label">
                                                            Order Total
                                                        </span>
                                                        <strong>
                                                            {formatBdt(totalMinor)}
                                                        </strong>
                                                    </div>
                                                )}

                                            <p className="replenishment-section-description">
                                                Supplier requirement and offer
                                                limits are checked again when
                                                saving.
                                            </p>
                                        </section>
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {saving && <LoadingIndicator />}
                </div>

                <footer className="replenishment-modal-footer">
                    <button
                        type="button"
                        className="replenishment-secondary-btn"
                        disabled={saving}
                        onClick={onClose}
                    >
                        Close
                    </button>

                    <button
                        type="button"
                        className="replenishment-primary-btn"
                        disabled={
                            disabled || !(isReview ? validReview : validOrder)
                        }
                        onClick={submit}
                    >
                        {saving
                            ? "Processing..."
                            : isReview
                              ? "Save Decision"
                              : "Prepare Order"}
                    </button>
                </footer>
            </section>
        </div>
    );
}