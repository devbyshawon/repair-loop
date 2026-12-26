import { useEffect, useState } from "react";

import {
    formatPurchaseDate,
    formatPurchaseMoney,
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

function Notice({ type = "info", children }) {
    return (
        <div className={`purchase-notice ${type}`} role="status">
            {children}
        </div>
    );
}

const matchMethodLabel = (method) => {
    switch (method) {
        case "EXPLICIT":
            return "explicit requirement link";
        case "SPECIFICATION_CODE":
            return "specification code";
        case "PART_NAME":
            return "exact part name";
        case "AMBIGUOUS_NAME":
            return "ambiguous part name";
        case "MISSING_LINKED_PART":
            return "missing linked part";
        case "DEMO":
            return "demo fixture";
        default:
            return "unlinked";
    }
};

export default function CreatePurchaseOrderDialog({
    api,
    onClose,
    onCreated,
}) {
    const [offers, setOffers] = useState([]);
    const [emptyMessage, setEmptyMessage] = useState("");
    const [offerReference, setOfferReference] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);

    const selectedOffer = offers.find(
        (offer) => offer.reference === offerReference
    );

    const isLinked = Boolean(selectedOffer?.part?._id);
    const remainingOfferQty = selectedOffer
        ? Math.min(
              selectedOffer.offeredQuantity,
              selectedOffer.remainingQuantity ?? selectedOffer.offeredQuantity
          )
        : 0;

    const orderedQuantity = Number(quantity);

    const validQuantity =
        Boolean(selectedOffer) &&
        isLinked &&
        remainingOfferQty > 0 &&
        quantity.trim() !== "" &&
        Number.isSafeInteger(orderedQuantity) &&
        orderedQuantity > 0 &&
        orderedQuantity <= remainingOfferQty;

    const totalMinor =
        selectedOffer && validQuantity
            ? orderedQuantity * selectedOffer.unitCostMinor +
              selectedOffer.deliveryChargeMinor
            : null;

    useEffect(() => {
        let active = true;

        api.getSelectedOffers()
            .then((data) => {
                if (!active) return;
                setOffers(data.offers || []);
                setEmptyMessage(data.message || "");
            })
            .catch((requestError) => {
                if (!active) return;
                setError(purchaseErrorMessage(requestError));
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api]);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || uncertain) return;

        if (!validQuantity || !Number.isSafeInteger(totalMinor)) {
            setError(
                "Select a linked offer with remaining allowance and enter a valid quantity."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.createOrder({
                offerReference,
                orderedQuantity,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500) {
                setUncertain(true);
                setError(
                    "The creation result could not be confirmed. Close this dialog and refresh the order list before creating another order."
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onCreated(result);
    };

    const disabled = saving || uncertain;

    const offerOptionLabel = (offer) => {
        const partLabel =
            offer.part?.name || offer.partName || "Unlinked part";
        const codeLabel = offer.specificationCode || offer.part?.partCode || "";
        const available = Math.min(
            offer.offeredQuantity,
            offer.remainingQuantity ?? offer.offeredQuantity
        );

        let statusTag = `${available} rem.`;
        if (!offer.part?._id) {
            statusTag = "Unlinked";
        } else if (available <= 0) {
            statusTag = "Fully ordered";
        } else if (offer.source === "DEMO") {
            statusTag = `Demo · ${available} rem.`;
        }

        return `${partLabel} — ${offer.supplierName}${codeLabel ? ` | ${codeLabel}` : ""} | ${statusTag}`;
    };

    return (
        <div
            className="purchase-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) {
                    onClose();
                }
            }}
        >
            <section
                className="purchase-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="create-purchase-title"
            >
                <header className="purchase-dialog-header">
                    <div>
                        <div className="purchase-eyebrow">Purchase management</div>
                        <h2 id="create-purchase-title">Create Purchase Order</h2>
                        <p>
                            Select an approved supplier offer and enter the order
                            quantity.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="purchase-dialog-close"
                        onClick={onClose}
                        disabled={saving}
                        aria-label="Close dialog"
                    >
                        ×
                    </button>
                </header>

                <form className="purchase-form" onSubmit={handleSubmit}>
                    <div className="purchase-dialog-content">
                        <Notice type="info">
                            Manager approval is required before this order can be
                            emailed. Creating an order does not increase stock.
                        </Notice>

                        {error && <Notice type="error">{error}</Notice>}

                        {loading ? (
                            <div className="purchase-loading">
                                Loading selected supplier offers...
                            </div>
                        ) : offers.length === 0 ? (
                            <Notice type="warning">
                                {emptyMessage ||
                                    "No selected supplier offers are available."}
                            </Notice>
                        ) : (
                            <>
                                <div className="purchase-field">
                                    <label htmlFor="purchase-selected-offer">
                                        Selected supplier offer *
                                    </label>
                                    <select
                                        id="purchase-selected-offer"
                                        required
                                        value={offerReference}
                                        disabled={disabled}
                                        onChange={(event) => {
                                            const nextRef = event.target.value;
                                            const nextOffer = offers.find(
                                                (item) => item.reference === nextRef
                                            );
                                            const nextMax = nextOffer
                                                ? Math.min(
                                                      nextOffer.offeredQuantity,
                                                      nextOffer.remainingQuantity ??
                                                          nextOffer.offeredQuantity
                                                  )
                                                : 0;
                                            setOfferReference(nextRef);
                                            setQuantity(nextMax > 0 ? "1" : "0");
                                            setError("");
                                        }}
                                    >
                                        <option value="">
                                            Choose a supplier offer
                                        </option>
                                        {offers.map((offer) => (
                                            <option
                                                key={offer.reference}
                                                value={offer.reference}
                                            >
                                                {offerOptionLabel(offer)}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {selectedOffer && (
                                    <>
                                        {selectedOffer.source === "DEMO" && (
                                            <Notice type="warning">
                                                This is a development demo offer
                                                (enabled via environment flag).
                                            </Notice>
                                        )}

                                        {!isLinked && (
                                            <Notice type="warning">
                                                This selected offer cannot be ordered
                                                yet because it is not linked to an
                                                inventory part (
                                                {matchMethodLabel(
                                                    selectedOffer.partMatchMethod
                                                )}
                                                ). Open Supplier Quotation Comparison
                                                to link the requirement to an
                                                inventory part.
                                            </Notice>
                                        )}

                                        {isLinked && remainingOfferQty <= 0 && (
                                            <Notice type="warning">
                                                All units for this selected
                                                requirement have already been
                                                allocated to active purchase orders.
                                            </Notice>
                                        )}

                                        {selectedOffer.source === "F3" &&
                                            isLinked &&
                                            selectedOffer.partMatchMethod !==
                                                "EXPLICIT" && (
                                                <Notice type="info">
                                                    Matched to inventory part{" "}
                                                    <strong>
                                                        {selectedOffer.part.partCode}
                                                    </strong>{" "}
                                                    via{" "}
                                                    {matchMethodLabel(
                                                        selectedOffer.partMatchMethod
                                                    )}
                                                    . Linking it explicitly in
                                                    Supplier Quotation Comparison is
                                                    recommended.
                                                </Notice>
                                            )}

                                        <div className="purchase-detail-card">
                                            <h3>Selected offer details</h3>
                                            <dl className="purchase-detail-list">
                                                <div>
                                                    <dt>Source</dt>
                                                    <dd>
                                                        {selectedOffer.source === "F3"
                                                            ? "Supplier Comparison (F3)"
                                                            : "Demo Fixture"}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Inventory part</dt>
                                                    <dd>
                                                        {selectedOffer.part
                                                            ? `${selectedOffer.part.name} (${selectedOffer.part.partCode})`
                                                            : `${selectedOffer.partName || "—"} (Unlinked)`}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Supplier</dt>
                                                    <dd>{selectedOffer.supplierName}</dd>
                                                </div>
                                                <div>
                                                    <dt>Specification code</dt>
                                                    <dd>
                                                        {selectedOffer.specificationCode ||
                                                            "—"}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Specification</dt>
                                                    <dd>{selectedOffer.specification}</dd>
                                                </div>
                                                <div>
                                                    <dt>Offered / Required qty</dt>
                                                    <dd>
                                                        {selectedOffer.offeredQuantity} /{" "}
                                                        {selectedOffer.requiredQuantity ??
                                                            selectedOffer.offeredQuantity}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Already allocated</dt>
                                                    <dd>
                                                        {selectedOffer.allocatedQuantity ??
                                                            0}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Remaining orderable</dt>
                                                    <dd>{remainingOfferQty}</dd>
                                                </div>
                                                <div>
                                                    <dt>Unit price</dt>
                                                    <dd>
                                                        {formatPurchaseMoney(
                                                            selectedOffer.unitCostMinor
                                                        )}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Delivery charge</dt>
                                                    <dd>
                                                        {formatPurchaseMoney(
                                                            selectedOffer.deliveryChargeMinor
                                                        )}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Expected delivery</dt>
                                                    <dd>
                                                        {formatPurchaseDate(
                                                            selectedOffer.expectedDeliveryDate
                                                        )}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt>Warranty</dt>
                                                    <dd>{selectedOffer.warrantyTerms}</dd>
                                                </div>
                                            </dl>
                                        </div>

                                        <div
                                            className="purchase-field"
                                            style={{ marginTop: 16 }}
                                        >
                                            <label htmlFor="purchase-order-quantity">
                                                Order quantity *
                                            </label>
                                            <input
                                                id="purchase-order-quantity"
                                                required
                                                type="number"
                                                min="1"
                                                max={Math.max(1, remainingOfferQty)}
                                                step="1"
                                                value={quantity}
                                                disabled={
                                                    disabled ||
                                                    !isLinked ||
                                                    remainingOfferQty <= 0
                                                }
                                                onChange={(event) =>
                                                    setQuantity(event.target.value)
                                                }
                                            />
                                            <small>
                                                Maximum remaining orderable quantity:{" "}
                                                {remainingOfferQty}.
                                            </small>
                                        </div>

                                        {Number.isSafeInteger(totalMinor) && (
                                            <div className="purchase-detail-card">
                                                <div className="purchase-eyebrow">
                                                    Order estimate
                                                </div>
                                                <strong>
                                                    Total including delivery:{" "}
                                                    {formatPurchaseMoney(totalMinor)}
                                                </strong>
                                            </div>
                                        )}
                                    </>
                                )}
                            </>
                        )}
                    </div>

                    <footer className="purchase-dialog-footer">
                        <button
                            type="button"
                            className="purchase-secondary-btn"
                            disabled={saving}
                            onClick={onClose}
                        >
                            Close
                        </button>

                        <button
                            type="submit"
                            className="purchase-primary-btn"
                            disabled={
                                loading ||
                                disabled ||
                                !validQuantity ||
                                !Number.isSafeInteger(totalMinor)
                            }
                        >
                            {saving ? "Creating..." : "Create Order"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}