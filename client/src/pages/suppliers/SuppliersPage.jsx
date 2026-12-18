import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getSession } from "../../utils/authSession";
import { supplierAPI } from "../../services/authService";

import "../../styles/inventory.css";

const emptyOffer = {
    supplierName: "",
    offeredSpecification: "",
    specificationCode: "",
    offeredQuantity: "1",
    unitPrice: "",
    deliveryCharge: "0",
    expectedDeliveryDate: "",
    warrantyTerms: "",
};

const emptyRequirement = {
    partName: "",
    deviceModel: "",
    requiredSpecification: "",
    specificationCode: "",
    requiredQuantity: "1",
};

const SuppliersPage = () => {
    const [searchParams] = useSearchParams();
    const role = getSession()?.user?.role;

    const canSubmitOffers = ["Inventory Officer", "Admin"].includes(role);
    const canSelect = ["Manager", "Admin"].includes(role);

    const [requirementId, setRequirementId] = useState(
        searchParams.get("id") || ""
    );
    const [requirement, setRequirement] = useState(null);
    const [offers, setOffers] = useState([]);
    const [selection, setSelection] = useState(null);

    const [offer, setOffer] = useState({ ...emptyOffer });
    const [selectedOfferId, setSelectedOfferId] = useState("");
    const [selectionReason, setSelectionReason] = useState("");

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const [requirementModalOpen, setRequirementModalOpen] = useState(false);
    const [newRequirement, setNewRequirement] = useState({
        ...emptyRequirement,
    });

    const request = async (action) => {
        setLoading(true);
        setError("");
        setMessage("");

        try {
            await action();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "The request could not be completed. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    const fetchRequirementData = async (id) => {
        const [
            requirementResponse,
            offersResponse,
            selectionResponse,
        ] = await Promise.all([
            supplierAPI.getRequirement(id),
            supplierAPI.compareOffers(id),
            supplierAPI.getSelection(id),
        ]);

        const requirementData = requirementResponse.data.data;
        const offersData = offersResponse.data.data;
        const selectionData = selectionResponse.data.data;

        setRequirement(requirementData);
        setOffers(offersData.offers || []);

        setSelection(
            selectionData?.selection
                ? {
                    ...selectionData.selection,
                    status: selectionData.status,
                }
                : null
        );

        setRequirementId(id);
        setSelectedOfferId("");
    };

    const loadRequirement = async (id = requirementId) => {
        const cleanId = id.trim();

        if (!cleanId) {
            setError("Enter a supplier requirement ID first.");
            return;
        }

        await request(async () => {
            await fetchRequirementData(cleanId);
            setMessage("Supplier requirement and quotation details loaded.");
        });
    };

    useEffect(() => {
        const id = searchParams.get("id");

        if (id) {
            loadRequirement(id);
        }
    }, []);

    const updateOffer = (event) => {
        const { name, value } = event.target;

        setOffer((current) => ({
            ...current,
            [name]: value,
        }));
    };

    const updateRequirement = (event) => {
        const { name, value } = event.target;

        setNewRequirement((current) => ({
            ...current,
            [name]: value,
        }));
    };

    const closeRequirementModal = () => {
        if (loading) return;

        setRequirementModalOpen(false);
        setNewRequirement({ ...emptyRequirement });
    };

    const createRequirement = async (event) => {
        event.preventDefault();

        await request(async () => {
            const response = await supplierAPI.createRequirement({
                ...newRequirement,
                partName: newRequirement.partName.trim(),
                deviceModel: newRequirement.deviceModel.trim(),
                requiredSpecification:
                    newRequirement.requiredSpecification.trim(),
                specificationCode: newRequirement.specificationCode.trim(),
                requiredQuantity: Number(newRequirement.requiredQuantity),
            });

            const createdRequirement = response.data.data;
            const id = createdRequirement._id || createdRequirement.id;

            if (!id) {
                throw new Error(
                    "The requirement was created, but its ID could not be retrieved."
                );
            }

            setRequirementModalOpen(false);
            setNewRequirement({ ...emptyRequirement });
            setRequirementId(id);

            await fetchRequirementData(id);

            setMessage(
                "Supplier requirement created successfully. You can now manage its quotations."
            );
        });
    };

    const submitOffer = async (event) => {
        event.preventDefault();

        if (!requirementId) return;

        await request(async () => {
            await supplierAPI.createOffer(requirementId, {
                ...offer,
                offeredQuantity: Number(offer.offeredQuantity),
                unitPrice: Number(offer.unitPrice),
                deliveryCharge: Number(offer.deliveryCharge),
            });

            setOffer({ ...emptyOffer });
            await fetchRequirementData(requirementId);

            setMessage("Supplier offer submitted successfully.");
        });
    };

    const compareOffers = async () => {
        if (!requirementId) return;

        await request(async () => {
            const response = await supplierAPI.compareOffers(requirementId);

            setOffers(response.data.data.offers || []);
            setSelectedOfferId("");
            setMessage("Supplier quotation comparison refreshed.");
        });
    };

    const selectOffer = async (event) => {
        event.preventDefault();

        if (!selectedOfferId) return;

        await request(async () => {
            await supplierAPI.selectOffer(requirementId, {
                selectedOfferId,
                selectionReason: selectionReason.trim(),
            });

            const response = await supplierAPI.getSelection(requirementId);
            const selectionData = response.data.data;

            setSelection(
                selectionData?.selection
                    ? {
                        ...selectionData.selection,
                        status: selectionData.status,
                    }
                    : null
            );

            setRequirement((previous) =>
                previous
                    ? { ...previous, status: selectionData.status }
                    : previous
            );

            setSelectionReason("");
            setMessage("Supplier offer selected successfully.");
        });
    };

    const clearRequirement = () => {
        setRequirement(null);
        setOffers([]);
        setSelection(null);
        setRequirementId("");
        setSelectedOfferId("");
        setSelectionReason("");
        setOffer({ ...emptyOffer });
        setError("");
        setMessage("");
    };

    const money = (value) =>
        Number(value || 0).toLocaleString("en-BD", {
            style: "currency",
            currency: "BDT",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });

    return (
        <main className="inventory-page repair-page">
            <div className="inventory-content">

                {/* PAGE HEADER */}
                <header className="repair-page-header inventory-header">
                    <div className="inventory-header-info">
                        <p className="repair-eyebrow">
                            PROCUREMENT & SUPPLIER MANAGEMENT
                        </p>

                        <h1>Supplier Quotation Comparison</h1>

                        <p>
                            Manage supplier requirements, review quotations,
                            compare prices and select the most suitable offer.
                        </p>

                        {requirement && (
                            <span className="inventory-user-info">
                                Active requirement: {requirement.partName}
                            </span>
                        )}
                    </div>

                    <div className="inventory-header-actions">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            onClick={clearRequirement}
                            disabled={loading || !requirement}
                        >
                            Clear View
                        </button>

                        {canSubmitOffers && (
                            <button
                                type="button"
                                className="repair-primary-btn"
                                onClick={() => {
                                    setError("");
                                    setMessage("");
                                    setRequirementModalOpen(true);
                                }}
                                disabled={loading}
                            >
                                + New Requirement
                            </button>
                        )}
                    </div>
                </header>

                {/* NOTIFICATIONS */}
                {error && (
                    <div
                        className="repair-alert"
                        role="alert"
                        style={{ marginBottom: 16 }}
                    >
                        {error}
                    </div>
                )}

                {message && (
                    <div
                        className="repair-success"
                        role="status"
                        style={{ marginBottom: 16 }}
                    >
                        {message}
                    </div>
                )}

                {/* REQUIREMENT LOOKUP */}
                <section className="repair-list-card" style={{ marginBottom: 22 }}>
                    <div className="repair-list-heading">
                        <div>
                            <p className="repair-eyebrow">REQUIREMENT MANAGEMENT</p>
                            <h2>Find a Supplier Requirement</h2>
                            <p>
                                Load an existing requirement to review and manage
                                its supplier quotations.
                            </p>
                        </div>
                    </div>

                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            loadRequirement();
                        }}
                        style={{
                            display: "grid",
                            gridTemplateColumns: "minmax(0, 1fr) auto",
                            gap: 14,
                            alignItems: "end",
                        }}
                    >
                        <label className="repair-field">
                            <span>Requirement ID <i>*</i></span>
                            <input
                                value={requirementId}
                                onChange={(event) =>
                                    setRequirementId(event.target.value)
                                }
                                placeholder="Enter or paste requirement ID"
                                required
                            />
                        </label>

                        <button
                            type="submit"
                            className="repair-primary-btn"
                            disabled={loading}
                        >
                            {loading ? "Loading…" : "Load Requirement"}
                        </button>
                    </form>
                </section>

                {/* LOADING */}
                {loading && !requirement && (
                    <div className="inventory-loading" role="status">
                        <span
                            className="inventory-spinner"
                            aria-hidden="true"
                        />
                        <span>Loading supplier information…</span>
                    </div>
                )}

                {/* EMPTY STATE */}
                {!requirement && !loading && (
                    <section className="repair-list-card">
                        <div className="inventory-empty-state">
                            <strong>No requirement selected</strong>
                            <span>
                                Load an existing requirement or create a new one
                                to begin managing supplier quotations.
                            </span>

                            {canSubmitOffers && (
                                <button
                                    type="button"
                                    className="repair-primary-btn"
                                    style={{ marginTop: 16 }}
                                    onClick={() => setRequirementModalOpen(true)}
                                >
                                    + Create New Requirement
                                </button>
                            )}
                        </div>
                    </section>
                )}

                {requirement && (
                    <>
                        {/* REQUIREMENT OVERVIEW */}
                        <section
                            className="repair-list-card"
                            style={{ marginBottom: 22 }}
                        >
                            <div className="repair-list-heading">
                                <div>
                                    <p className="repair-eyebrow">
                                        REQUIREMENT OVERVIEW
                                    </p>
                                    <h2>{requirement.partName}</h2>
                                    <p>{requirement.deviceModel}</p>
                                </div>

                                <span
                                    className={`inventory-status ${
                                        requirement.status === "open"
                                            ? "inventory-status--low"
                                            : "inventory-status--in"
                                    }`}
                                >
                                    {requirement.status}
                                </span>
                            </div>

                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns:
                                        "repeat(auto-fit, minmax(180px, 1fr))",
                                    gap: 14,
                                    marginTop: 18,
                                }}
                            >
                                <div className="inventory-notice inventory-notice--info">
                                    <small>Required quantity</small>
                                    <h2 style={{ margin: "6px 0 0" }}>
                                        {requirement.requiredQuantity}
                                    </h2>
                                </div>

                                <div className="inventory-notice inventory-notice--info">
                                    <small>Specification code</small>
                                    <h2
                                        style={{
                                            margin: "6px 0 0",
                                            fontSize: 17,
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {requirement.specificationCode}
                                    </h2>
                                </div>

                                <div className="inventory-notice inventory-notice--info">
                                    <small>Supplier offers</small>
                                    <h2 style={{ margin: "6px 0 0" }}>
                                        {offers.length}
                                    </h2>
                                </div>
                            </div>

                            <div style={{ marginTop: 18 }}>
                                <p className="repair-eyebrow">
                                    REQUIRED SPECIFICATION
                                </p>
                                <p style={{ margin: "6px 0 0", lineHeight: 1.7 }}>
                                    {requirement.requiredSpecification}
                                </p>
                            </div>
                        </section>

                        {/* SUBMIT SUPPLIER OFFER */}
                        {canSubmitOffers && requirement.status === "open" && (
                            <section
                                className="repair-list-card"
                                style={{ marginBottom: 22 }}
                            >
                                <div className="repair-list-heading">
                                    <div>
                                        <p className="repair-eyebrow">
                                            SUPPLIER RESPONSE
                                        </p>
                                        <h2>Submit Supplier Offer</h2>
                                        <p>
                                            Record the supplier's quotation
                                            against this requirement.
                                        </p>
                                    </div>
                                </div>

                                <form onSubmit={submitOffer}>
                                    <div
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns:
                                                "repeat(auto-fit, minmax(230px, 1fr))",
                                            gap: "18px 20px",
                                        }}
                                    >
                                        {[
                                            ["supplierName", "Supplier name", "text"],
                                            [
                                                "offeredSpecification",
                                                "Offered specification",
                                                "text",
                                            ],
                                            [
                                                "specificationCode",
                                                "Specification code",
                                                "text",
                                            ],
                                            [
                                                "offeredQuantity",
                                                "Offered quantity",
                                                "number",
                                            ],
                                            ["unitPrice", "Unit price (BDT)", "number"],
                                            [
                                                "deliveryCharge",
                                                "Delivery charge (BDT)",
                                                "number",
                                            ],
                                            [
                                                "expectedDeliveryDate",
                                                "Expected delivery date",
                                                "date",
                                            ],
                                            ["warrantyTerms", "Warranty terms", "text"],
                                        ].map(([name, label, type]) => (
                                            <label className="repair-field" key={name}>
                                                <span>{label} <i>*</i></span>
                                                <input
                                                    type={type}
                                                    name={name}
                                                    value={offer[name]}
                                                    onChange={updateOffer}
                                                    min={
                                                        type === "number"
                                                            ? name === "offeredQuantity"
                                                                ? "1"
                                                                : "0"
                                                            : undefined
                                                    }
                                                    step={
                                                        type === "number" &&
                                                        name !== "offeredQuantity"
                                                            ? "0.01"
                                                            : undefined
                                                    }
                                                    required
                                                />
                                            </label>
                                        ))}
                                    </div>

                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "flex-end",
                                            marginTop: 22,
                                        }}
                                    >
                                        <button
                                            type="submit"
                                            className="repair-primary-btn"
                                            disabled={loading}
                                        >
                                            {loading
                                                ? "Submitting…"
                                                : "Submit Supplier Offer"}
                                        </button>
                                    </div>
                                </form>
                            </section>
                        )}

                        {/* QUOTATION COMPARISON */}
                        <section
                            className="repair-list-card"
                            style={{ marginBottom: 22 }}
                        >
                            <div className="repair-list-heading">
                                <div>
                                    <p className="repair-eyebrow">
                                        QUOTATION REVIEW
                                    </p>
                                    <h2>Supplier Offers</h2>
                                    <p>
                                        Compare specifications, offered quantities,
                                        prices and eligibility.
                                    </p>
                                </div>

                                <div className="inventory-header-actions">
                                    <span className="inventory-total-pill">
                                        {offers.length} offers
                                    </span>

                                    <button
                                        type="button"
                                        className="repair-secondary-btn"
                                        onClick={compareOffers}
                                        disabled={loading}
                                    >
                                        Refresh Comparison
                                    </button>
                                </div>
                            </div>

                            {offers.length === 0 ? (
                                <div className="inventory-empty-state">
                                    <strong>No supplier offers yet</strong>
                                    <span>
                                        Submitted supplier quotations will
                                        appear here for comparison.
                                    </span>
                                </div>
                            ) : (
                                <div className="repair-table-wrapper">
                                    <table
                                        className="repair-table"
                                        aria-label="Supplier quotation comparison"
                                    >
                                        <thead>
                                            <tr>
                                                <th scope="col">Supplier</th>
                                                <th scope="col">Specification</th>
                                                <th scope="col">Quantity</th>
                                                <th scope="col">Unit price</th>
                                                <th scope="col">Delivery</th>
                                                <th scope="col">Total cost</th>
                                                <th scope="col">Eligibility</th>
                                                {canSelect && (
                                                    <th scope="col">Select</th>
                                                )}
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {offers.map((item) => {
                                                const evaluation =
                                                    item.evaluation || item;
                                                const id = item._id || item.id;
                                                const eligible =
                                                    evaluation.isEligible === true;

                                                return (
                                                    <tr key={id}>
                                                        <td data-label="Supplier">
                                                            <strong>
                                                                {item.supplierName}
                                                            </strong>
                                                        </td>

                                                        <td data-label="Specification">
                                                            <div>
                                                                {item.offeredSpecification}
                                                            </div>
                                                            <small>
                                                                {item.specificationCode}
                                                            </small>
                                                        </td>

                                                        <td data-label="Quantity">
                                                            {item.offeredQuantity}
                                                        </td>

                                                        <td data-label="Unit price">
                                                            {money(item.unitPrice)}
                                                        </td>

                                                        <td data-label="Delivery">
                                                            {money(item.deliveryCharge)}
                                                        </td>

                                                        <td data-label="Total cost">
                                                            <strong>
                                                                {money(evaluation.totalCost)}
                                                            </strong>
                                                        </td>

                                                        <td data-label="Eligibility">
                                                            <span
                                                                className={`inventory-status ${
                                                                    eligible
                                                                        ? "inventory-status--in"
                                                                        : evaluation.isEligible === false
                                                                            ? "inventory-status--out"
                                                                            : "inventory-status--low"
                                                                }`}
                                                            >
                                                                {eligible
                                                                    ? "Eligible"
                                                                    : evaluation.isEligible === false
                                                                        ? "Not eligible"
                                                                        : "Not evaluated"}
                                                            </span>

                                                            {evaluation.ineligibilityReasons?.length > 0 && (
                                                                <ul
                                                                    style={{
                                                                        margin: "8px 0 0",
                                                                        paddingLeft: 18,
                                                                    }}
                                                                >
                                                                    {evaluation.ineligibilityReasons.map(
                                                                        (reason, index) => (
                                                                            <li key={index}>
                                                                                {reason}
                                                                            </li>
                                                                        )
                                                                    )}
                                                                </ul>
                                                            )}
                                                        </td>

                                                        {canSelect && (
                                                            <td data-label="Select">
                                                                <input
                                                                    type="radio"
                                                                    name="selectedOffer"
                                                                    value={id}
                                                                    checked={
                                                                        selectedOfferId === id
                                                                    }
                                                                    onChange={() =>
                                                                        setSelectedOfferId(id)
                                                                    }
                                                                    disabled={
                                                                        !eligible ||
                                                                        requirement.status !== "open"
                                                                    }
                                                                    aria-label={`Select ${item.supplierName}`}
                                                                />
                                                            </td>
                                                        )}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>

                        {/* MANAGER SELECTION */}
                        {canSelect &&
                            requirement.status === "open" &&
                            offers.length > 0 && (
                                <section
                                    className="repair-list-card"
                                    style={{ marginBottom: 22 }}
                                >
                                    <div className="repair-list-heading">
                                        <div>
                                            <p className="repair-eyebrow">
                                                MANAGER REVIEW
                                            </p>
                                            <h2>Record Supplier Selection</h2>
                                            <p>
                                                Select an eligible offer and
                                                document the reason for your decision.
                                            </p>
                                        </div>
                                    </div>

                                    <form onSubmit={selectOffer}>
                                        <label className="repair-field">
                                            <span>Selection reason <i>*</i></span>
                                            <textarea
                                                rows={4}
                                                value={selectionReason}
                                                onChange={(event) =>
                                                    setSelectionReason(event.target.value)
                                                }
                                                minLength={10}
                                                maxLength={1000}
                                                placeholder="Explain why this supplier was selected."
                                                required
                                            />
                                            <small>
                                                {selectionReason.trim().length} characters.
                                                Minimum 10 characters.
                                            </small>
                                        </label>

                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "flex-end",
                                                marginTop: 18,
                                            }}
                                        >
                                            <button
                                                type="submit"
                                                className="repair-primary-btn"
                                                disabled={
                                                    loading ||
                                                    !selectedOfferId ||
                                                    selectionReason.trim().length < 10
                                                }
                                            >
                                                Confirm Supplier Selection
                                            </button>
                                        </div>
                                    </form>
                                </section>
                            )}

                        {/* SELECTED SUPPLIER */}
                        {selection && (
                            <section className="repair-list-card">
                                <div className="repair-list-heading">
                                    <div>
                                        <p className="repair-eyebrow">
                                            FINAL PROCUREMENT DECISION
                                        </p>
                                        <h2>Selected Supplier</h2>
                                        <p>
                                            The supplier selection recorded
                                            for this requirement.
                                        </p>
                                    </div>

                                    <span className="inventory-status inventory-status--in">
                                        {selection.status}
                                    </span>
                                </div>

                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                            "repeat(auto-fit, minmax(190px, 1fr))",
                                        gap: 14,
                                        marginTop: 16,
                                    }}
                                >
                                    <div className="inventory-notice inventory-notice--info">
                                        <small>Selected supplier</small>
                                        <h2
                                            style={{
                                                margin: "6px 0 0",
                                                fontSize: 18,
                                            }}
                                        >
                                            {selection.supplierName}
                                        </h2>
                                    </div>

                                    <div className="inventory-notice inventory-notice--info">
                                        <small>Selected total cost</small>
                                        <h2
                                            style={{
                                                margin: "6px 0 0",
                                                fontSize: 18,
                                            }}
                                        >
                                            {money(selection.totalCost)}
                                        </h2>
                                    </div>
                                </div>

                                <div style={{ marginTop: 18 }}>
                                    <p className="repair-eyebrow">
                                        SELECTION REASON
                                    </p>
                                    <p style={{ margin: "6px 0 0", lineHeight: 1.7 }}>
                                        {selection.selectionReason}
                                    </p>
                                </div>
                            </section>
                        )}
                    </>
                )}
            </div>

            {/* CREATE REQUIREMENT MODAL */}
            {requirementModalOpen && (
                <div
                    className="inventory-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeRequirementModal();
                        }
                    }}
                >
                    <section
                        className="inventory-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="requirement-modal-title"
                    >
                        <form onSubmit={createRequirement}>
                            <header className="inventory-modal-header">
                                <div>
                                    <p className="repair-eyebrow">
                                        PROCUREMENT MANAGEMENT
                                    </p>
                                    <h2 id="requirement-modal-title">
                                        New Supplier Requirement
                                    </h2>
                                    <p>
                                        Define the spare part and specification
                                        required from suppliers.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    className="repair-modal-close"
                                    onClick={closeRequirementModal}
                                    disabled={loading}
                                    aria-label="Close dialog"
                                >
                                    ×
                                </button>
                            </header>

                            <div className="inventory-modal-content">
                                {error && (
                                    <div className="repair-alert" role="alert" style={{ marginBottom: 16 }}>
                                        {error}
                                    </div>
                                )}
                                <div className="inventory-form-grid">
                                    <label className="repair-field">
                                        <span>Part name <i>*</i></span>
                                        <input
                                            autoFocus
                                            name="partName"
                                            value={newRequirement.partName}
                                            onChange={updateRequirement}
                                            placeholder="e.g. Laptop battery"
                                            required
                                            disabled={loading}
                                            maxLength={150}
                                        />
                                    </label>

                                    <label className="repair-field">
                                        <span>Device model <i>*</i></span>
                                        <input
                                            name="deviceModel"
                                            value={newRequirement.deviceModel}
                                            onChange={updateRequirement}
                                            placeholder="e.g. Dell Latitude 5420"
                                            required
                                            disabled={loading}
                                            maxLength={150}
                                        />
                                    </label>

                                    <label className="repair-field inventory-field-full">
                                        <span>Required specification <i>*</i></span>
                                        <textarea
                                            name="requiredSpecification"
                                            value={newRequirement.requiredSpecification}
                                            onChange={updateRequirement}
                                            rows={4}
                                            placeholder="Describe the required part specifications and technical requirements."
                                            required
                                            disabled={loading}
                                            maxLength={2000}
                                        />
                                    </label>

                                    <label className="repair-field">
                                        <span>Specification code <i>*</i></span>
                                        <input
                                            name="specificationCode"
                                            value={newRequirement.specificationCode}
                                            onChange={updateRequirement}
                                            placeholder="Enter specification code"
                                            required
                                            disabled={loading}
                                            maxLength={100}
                                        />
                                    </label>

                                    <label className="repair-field">
                                        <span>Required quantity <i>*</i></span>
                                        <input
                                            type="number"
                                            name="requiredQuantity"
                                            min="1"
                                            step="1"
                                            value={newRequirement.requiredQuantity}
                                            onChange={updateRequirement}
                                            required
                                            disabled={loading}
                                        />
                                    </label>
                                </div>

                                <div
                                    className="inventory-notice inventory-notice--info"
                                    style={{ marginTop: 20 }}
                                >
                                    <strong>Requirement information</strong>
                                    <p style={{ margin: "6px 0 0", lineHeight: 1.6 }}>
                                        Supplier offers will be evaluated against
                                        the specification and quantity entered here.
                                        Check these details before creating the requirement.
                                    </p>
                                </div>
                            </div>

                            <footer className="inventory-modal-footer">
                                <button
                                    type="button"
                                    className="repair-secondary-btn"
                                    onClick={closeRequirementModal}
                                    disabled={loading}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="repair-primary-btn"
                                    disabled={loading}
                                >
                                    {loading ? "Creating…" : "Create Requirement"}
                                </button>
                            </footer>
                        </form>
                    </section>
                </div>
            )}
        </main>
    );
};

export default SuppliersPage;