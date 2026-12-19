import { useEffect, useRef, useState } from "react";

import {
    claimErrorMessage,
    claimOutcomeUncertain,
    formatClaimDate,
    loadAllClaimPages,
} from "../utils/supplierClaimUtils";

export default function CreateSupplierClaimDialog({
    api,
    onClose,
    onCreated,
}) {
    const [orders, setOrders] = useState([]);
    const [orderId, setOrderId] = useState("");
    const [receipts, setReceipts] = useState([]);
    const [receiptId, setReceiptId] = useState("");
    const [origin, setOrigin] = useState("ACCEPTED_STOCK");
    const [quantity, setQuantity] = useState("1");
    const [defectDescription, setDefectDescription] = useState("");
    const [evidenceNote, setEvidenceNote] = useState("");
    const [requestedResolution, setRequestedResolution] =
        useState("REPLACEMENT");

    const [loadingOrders, setLoadingOrders] = useState(true);
    const [loadingReceipts, setLoadingReceipts] = useState(false);
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());

    const submitting = useRef(false);

    useEffect(() => {
        let active = true;

        loadAllClaimPages(
            (page) =>
                api.listOrders({
                    approvalStatus: "APPROVED",
                    page,
                    limit: 50,
                }),
            "orders"
        )
            .then(({ records }) => {
                if (!active) return;

                setOrders(
                    records.filter(
                        (order) =>
                            order.emailStatus === "SENT" &&
                            order.part?._id
                    )
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) setLoadingOrders(false);
            });

        return () => {
            active = false;
        };
    }, [api]);

    useEffect(() => {
        if (!orderId) return;

        let active = true;

        loadAllClaimPages((page) =>
            api.listReceipts(orderId, { page, limit: 50 })
        )
            .then(({ records }) => {
                if (!active) return;

                setReceipts(
                    records.filter(
                        (receipt) =>
                            receipt.claimableAcceptedQuantity > 0 ||
                            receipt.claimableDamagedQuantity > 0
                    )
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) setLoadingReceipts(false);
            });

        return () => {
            active = false;
        };
    }, [api, orderId]);

    const selectedOrder = orders.find(
        (order) => order._id === orderId
    );

    const selectedReceipt = receipts.find(
        (receipt) => receipt._id === receiptId
    );

    const maximumQuantity = selectedReceipt
        ? origin === "ACCEPTED_STOCK"
            ? selectedReceipt.claimableAcceptedQuantity
            : selectedReceipt.claimableDamagedQuantity
        : 0;

    const numericQuantity = Number(quantity);

    const valid =
        Boolean(selectedOrder && selectedReceipt) &&
        /^[1-9]\d*$/.test(quantity) &&
        Number.isSafeInteger(numericQuantity) &&
        numericQuantity <= maximumQuantity &&
        defectDescription.trim().length > 0 &&
        defectDescription.trim().length <= 2000 &&
        evidenceNote.trim().length > 0 &&
        evidenceNote.trim().length <= 2000;

    const disabled = saving || locked;

    const handleOrderChange = (event) => {
        const nextOrderId = event.target.value;

        setOrderId(nextOrderId);
        setReceipts([]);
        setReceiptId("");
        setQuantity("1");
        setError("");
        setLoadingReceipts(Boolean(nextOrderId));
    };

    const handleReceiptChange = (event) => {
        const nextReceiptId = event.target.value;

        const receipt = receipts.find(
            (item) => item._id === nextReceiptId
        );

        setReceiptId(nextReceiptId);
        setOrigin(
            receipt?.claimableAcceptedQuantity > 0
                ? "ACCEPTED_STOCK"
                : "DAMAGED_ON_ARRIVAL"
        );
        setQuantity("1");
        setError("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (!valid || disabled || submitting.current) return;

        submitting.current = true;
        setSaving(true);
        setError("");

        try {
            const result = await api.createClaim({
                receiptId,
                origin,
                quantity: numericQuantity,
                defectDescription: defectDescription.trim(),
                evidenceNote: evidenceNote.trim(),
                requestedResolution,
                operationKey,
            });

            onCreated(result);
        } catch (requestError) {
            setError(claimErrorMessage(requestError));

            if (claimOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            submitting.current = false;
            setSaving(false);
        }
    };

    return (
        <div
            className="repair-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (
                    event.target === event.currentTarget &&
                    !saving
                ) {
                    onClose();
                }
            }}
        >
            <section
                className="repair-modal f4-editor-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="f11-create-claim-title"
            >
                <header className="repair-modal-header">
                    <div>
                        <p className="repair-eyebrow">
                            SUPPLIER MANAGEMENT
                        </p>

                        <h2 id="f11-create-claim-title">
                            Create Supplier Claim
                        </h2>

                        <p>
                            Record a defective-part claim against a
                            purchase receipt.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-modal-close"
                        aria-label="Close dialog"
                        disabled={saving}
                        onClick={onClose}
                    >
                        ×
                    </button>
                </header>

                <form onSubmit={handleSubmit}>
                    <div className="repair-modal-content">
                        <div className="repair-alert f4-alert-info">
                            This records a demonstration claim linked
                            to a purchase receipt. Supplier responses
                            are entered manually.
                        </div>

                        {error && (
                            <div
                                className="repair-alert f4-alert-error"
                                role="alert"
                            >
                                {error}
                            </div>
                        )}

                        {locked && (
                            <div className="repair-alert f4-alert-warning">
                                Close this form and refresh the claims
                                list before trying again. Check whether
                                the claim was already recorded.
                            </div>
                        )}

                        <section>
                            <div className="intake-section-heading">
                                <div>
                                    <h2>Purchase Information</h2>
                                    <p>
                                        Select an approved purchase order
                                        and its corresponding receipt.
                                    </p>
                                </div>
                            </div>

                            {loadingOrders ? (
                                <div className="intake-loading">
                                    <p>Loading purchase orders...</p>
                                </div>
                            ) : (
                                <div className="repair-form-grid">
                                    <label className="repair-field f4-field-full">
                                        <span>Purchase order *</span>

                                        <select
                                            required
                                            value={orderId}
                                            disabled={disabled}
                                            onChange={handleOrderChange}
                                        >
                                            <option value="">
                                                Select purchase order
                                            </option>

                                            {orders.map((order) => (
                                                <option
                                                    key={order._id}
                                                    value={order._id}
                                                >
                                                    {order.part.name}
                                                    {" — "}
                                                    {order.selectedOffer.supplierName}
                                                    {" — "}
                                                    {order.orderNumber}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>
                            )}

                            {!loadingOrders && orders.length === 0 && (
                                <div className="repair-alert f4-alert-warning">
                                    No approved and sent purchase orders
                                    are available. Record a purchase
                                    delivery first.
                                </div>
                            )}

                            {selectedOrder && (
                                <div className="f4-selected-device">
                                    <h3>
                                        {selectedOrder.part?.name}
                                    </h3>

                                    <div className="f4-device-information">
                                        <div>
                                            <span>Supplier</span>
                                            <strong>
                                                {selectedOrder.selectedOffer.supplierName}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Purchase order</span>
                                            <strong>
                                                {selectedOrder.orderNumber}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Warranty</span>
                                            <strong>
                                                {selectedOrder.selectedOffer.warrantyTerms}
                                            </strong>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </section>

                        {loadingReceipts && (
                            <div className="intake-loading">
                                <p>Loading purchase receipts...</p>
                            </div>
                        )}

                        {orderId && !loadingReceipts && (
                            <section>
                                <div className="intake-section-heading">
                                    <div>
                                        <h2>Purchase Receipt</h2>
                                        <p>
                                            Choose a receipt with remaining
                                            claimable quantities.
                                        </p>
                                    </div>
                                </div>

                                <label className="repair-field">
                                    <span>Select receipt *</span>

                                    <select
                                        required
                                        value={receiptId}
                                        disabled={disabled}
                                        onChange={handleReceiptChange}
                                    >
                                        <option value="">
                                            Select purchase receipt
                                        </option>

                                        {receipts.map((receipt) => (
                                            <option
                                                key={receipt._id}
                                                value={receipt._id}
                                            >
                                                {formatClaimDate(receipt.receivedAt)}
                                                {" — Accepted available: "}
                                                {receipt.claimableAcceptedQuantity}
                                                {"; damaged available: "}
                                                {receipt.claimableDamagedQuantity}
                                                {" — "}
                                                {receipt._id.slice(-6)}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </section>
                        )}

                        {orderId &&
                            !loadingReceipts &&
                            receipts.length === 0 && (
                                <div className="repair-alert f4-alert-warning">
                                    No receipts with remaining claimable
                                    quantities were found for this order.
                                </div>
                            )}

                        {selectedReceipt && (
                            <section>
                                <div className="intake-section-heading">
                                    <div>
                                        <h2>Defective-Part Information</h2>
                                        <p>
                                            Specify the defect origin and
                                            the quantity being claimed.
                                        </p>
                                    </div>
                                </div>

                                <div className="repair-form-grid">
                                    <label className="repair-field f4-field-full">
                                        <span>Defective-part origin *</span>

                                        <select
                                            value={origin}
                                            disabled={disabled}
                                            onChange={(event) => {
                                                setOrigin(event.target.value);
                                                setQuantity("1");
                                            }}
                                        >
                                            <option
                                                value="ACCEPTED_STOCK"
                                                disabled={
                                                    selectedReceipt.claimableAcceptedQuantity <= 0
                                                }
                                            >
                                                Found defective after acceptance
                                            </option>

                                            <option
                                                value="DAMAGED_ON_ARRIVAL"
                                                disabled={
                                                    selectedReceipt.claimableDamagedQuantity <= 0
                                                }
                                            >
                                                Damaged on arrival
                                            </option>
                                        </select>
                                    </label>

                                    <div className="repair-alert f4-alert-info f4-field-full">
                                        {origin === "ACCEPTED_STOCK"
                                            ? "Creating this claim removes the quantity from usable stock. Do not separately record damage for the same items."
                                            : "These items never entered usable stock. Creating this claim will not subtract stock again."}
                                    </div>

                                    <label className="repair-field">
                                        <span>Claim quantity *</span>

                                        <input
                                            required
                                            type="number"
                                            min="1"
                                            max={maximumQuantity}
                                            step="1"
                                            value={quantity}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                setQuantity(event.target.value)
                                            }
                                        />

                                        <small>
                                            Enter 1 to {maximumQuantity}.
                                            The server also checks available stock.
                                        </small>
                                    </label>
                                </div>
                            </section>
                        )}

                        <section>
                            <div className="intake-section-heading">
                                <div>
                                    <h2>Claim Description and Evidence</h2>
                                    <p>
                                        Provide the inspection findings and
                                        requested supplier resolution.
                                    </p>
                                </div>
                            </div>

                            <div className="repair-form-grid">
                                <label className="repair-field f4-field-full">
                                    <span>Defect description *</span>

                                    <textarea
                                        required
                                        rows={4}
                                        maxLength={2000}
                                        value={defectDescription}
                                        disabled={disabled}
                                        onChange={(event) =>
                                            setDefectDescription(
                                                event.target.value
                                            )
                                        }
                                    />

                                    <small>
                                        Maximum 2000 characters.
                                    </small>
                                </label>

                                <label className="repair-field f4-field-full">
                                    <span>Supporting evidence notes *</span>

                                    <textarea
                                        required
                                        rows={4}
                                        maxLength={2000}
                                        value={evidenceNote}
                                        disabled={disabled}
                                        onChange={(event) =>
                                            setEvidenceNote(event.target.value)
                                        }
                                    />

                                    <small>
                                        Describe the inspection findings
                                        or evidence supporting this claim.
                                        Maximum 2000 characters.
                                    </small>
                                </label>

                                <label className="repair-field">
                                    <span>Requested resolution *</span>

                                    <select
                                        required
                                        value={requestedResolution}
                                        disabled={disabled}
                                        onChange={(event) =>
                                            setRequestedResolution(
                                                event.target.value
                                            )
                                        }
                                    >
                                        <option value="REPLACEMENT">
                                            Replacement
                                        </option>

                                        <option value="CREDIT">
                                            Supplier credit
                                        </option>
                                    </select>
                                </label>
                            </div>
                        </section>
                    </div>

                    <footer className="repair-modal-footer">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={saving}
                            onClick={onClose}
                        >
                            Close
                        </button>

                        <button
                            type="submit"
                            className="repair-primary-btn"
                            disabled={
                                !valid ||
                                disabled ||
                                loadingOrders ||
                                loadingReceipts
                            }
                        >
                            {saving ? "Saving..." : "Create Claim"}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
}