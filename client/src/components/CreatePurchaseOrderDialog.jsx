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

export default function CreatePurchaseOrderDialog({
    api,
    onClose,
    onCreated,
}) {
    const [offers, setOffers] = useState([]);
    const [offerReference, setOfferReference] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);

    const selectedOffer = offers.find(
        (offer) => offer.reference === offerReference
    );

    const orderedQuantity = Number(quantity);

    const validQuantity =
        quantity.trim() !== "" &&
        Number.isSafeInteger(orderedQuantity) &&
        orderedQuantity > 0 &&
        Boolean(selectedOffer) &&
        orderedQuantity <= selectedOffer.offeredQuantity;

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
                "Select an offer and enter a valid quantity within its offered quantity."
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
                        <p>Select an approved supplier offer and enter the order quantity.</p>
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
                            Manager approval is required before this order can be emailed.
                            Creating an order does not increase stock.
                        </Notice>

                        {error && <Notice type="error">{error}</Notice>}

                        {loading ? (
                            <div className="purchase-loading">
                                Loading selected supplier offers...
                            </div>
                        ) : offers.length === 0 ? (
                            <Notice type="warning">
                                No selected supplier offers are available.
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
                                        onChange={(event) =>
                                            setOfferReference(event.target.value)
                                        }
                                    >
                                        <option value="">Choose a supplier offer</option>
                                        {offers.map((offer) => (
                                            <option
                                                key={offer.reference}
                                                value={offer.reference}
                                            >
                                                {offer.part.name} — {offer.supplierName}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {selectedOffer && (
                                    <>
                                        {selectedOffer.source === "DEMO" && (
                                            <Notice type="warning">
                                                This is a development demo offer. Shared
                                                supplier-offer integration is pending.
                                            </Notice>
                                        )}

                                        <div className="purchase-detail-card">
                                            <h3>Selected offer details</h3>
                                            <dl className="purchase-detail-list">
                                                <div>
                                                    <dt>Part</dt>
                                                    <dd>{selectedOffer.part.name}</dd>
                                                </div>
                                                <div>
                                                    <dt>Supplier</dt>
                                                    <dd>{selectedOffer.supplierName}</dd>
                                                </div>
                                                <div>
                                                    <dt>Specification</dt>
                                                    <dd>{selectedOffer.specification}</dd>
                                                </div>
                                                <div>
                                                    <dt>Offered quantity</dt>
                                                    <dd>{selectedOffer.offeredQuantity}</dd>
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

                                        <div className="purchase-field" style={{ marginTop: 16 }}>
                                            <label htmlFor="purchase-order-quantity">
                                                Order quantity *
                                            </label>
                                            <input
                                                id="purchase-order-quantity"
                                                required
                                                type="number"
                                                min="1"
                                                max={selectedOffer.offeredQuantity}
                                                step="1"
                                                value={quantity}
                                                disabled={disabled}
                                                onChange={(event) =>
                                                    setQuantity(event.target.value)
                                                }
                                            />
                                            <small>
                                                Maximum available offer quantity:{" "}
                                                {selectedOffer.offeredQuantity}.
                                            </small>
                                        </div>

                                        <div className="purchase-detail-card">
                                            <div className="purchase-eyebrow">
                                                Order estimate
                                            </div>
                                            <strong>
                                                Total including delivery:{" "}
                                                {formatPurchaseMoney(totalMinor)}
                                            </strong>
                                        </div>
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