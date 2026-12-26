import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getSession } from "../../utils/authSession";
import { supplierAPI } from "../../services/supplierService";

import "../../styles/repair-warranty.css";
import "../../styles/supplier.css";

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
    partId: "",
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

    const [requirements, setRequirements] = useState([]);
    const [requirementsLoading, setRequirementsLoading] = useState(false);

    const [requirementId, setRequirementId] = useState(
        searchParams.get("id") || ""
    );

    const [requirement, setRequirement] = useState(null);
    const [offers, setOffers] = useState([]);
    const [selection, setSelection] = useState(null);

    const [offer, setOffer] = useState({ ...emptyOffer });
    const [newRequirement, setNewRequirement] = useState({
        ...emptyRequirement,
    });

    const [selectedOfferId, setSelectedOfferId] = useState("");
    const [selectionReason, setSelectionReason] = useState("");

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const [requirementModalOpen, setRequirementModalOpen] = useState(false);
    const [offerModalOpen, setOfferModalOpen] = useState(false);
    const [selectionModalOpen, setSelectionModalOpen] = useState(false);

    const [inventoryParts, setInventoryParts] = useState([]);
    const [inventoryPartsLoading, setInventoryPartsLoading] = useState(false);
    const [linkPartId, setLinkPartId] = useState("");

    const request = async (action) => {
        setLoading(true);
        setError("");
        setMessage("");

        try {
            await action();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                "The request could not be completed. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    const fetchRequirements = async () => {
        setRequirementsLoading(true);

        try {
            const response = await supplierAPI.getRequirements();

            setRequirements(
                response.data.data.requirements || []
            );
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Could not load supplier requirements."
            );
        } finally {
            setRequirementsLoading(false);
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
        setLinkPartId(requirementData?.part?._id || "");
    };

    const loadRequirement = async (id = requirementId) => {
        const cleanId = id.trim();

        if (!cleanId) {
            setError("Select a supplier requirement first.");
            return;
        }

        await request(async () => {
            await fetchRequirementData(cleanId);
            setMessage("Supplier requirement and quotation details loaded.");
        });
    };

    const fetchInventoryParts = async () => {
        setInventoryPartsLoading(true);
        try {
            const loaded = [];
            let page = 1;
            let totalPages = 1;

            while (page <= totalPages && page <= 50) {
                const response = await supplierAPI.getInventoryParts({
                    page,
                    limit: 100,
                });
                const payload = response.data || {};
                loaded.push(...(payload.parts || []));
                totalPages = payload.pagination?.pages || 1;
                page += 1;
            }

            setInventoryParts(loaded);
        } catch {
            setInventoryParts([]);
        } finally {
            setInventoryPartsLoading(false);
        }
    };

    useEffect(() => {
        fetchRequirements();
        fetchInventoryParts();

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

    const closeOfferModal = () => {
        if (loading) return;

        setOfferModalOpen(false);
        setOffer({ ...emptyOffer });
    };

    const closeSelectionModal = () => {
        if (loading) return;

        setSelectionModalOpen(false);
        setSelectionReason("");
        setSelectedOfferId("");
    };

    const createRequirement = async (event) => {
        event.preventDefault();

        await request(async () => {
            const response = await supplierAPI.createRequirement({
                ...newRequirement,
                partId: newRequirement.partId || null,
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

            await fetchRequirements();
            await fetchRequirementData(id);

            setMessage(
                "Supplier requirement created successfully. You can now manage its quotations."
            );
        });
    };

    const handleLinkPart = async (event) => {
        event.preventDefault();
        if (!requirementId || !linkPartId) return;

        await request(async () => {
            await supplierAPI.linkPart(requirementId, { partId: linkPartId });
            await fetchRequirementData(requirementId);
            await fetchRequirements();
            setMessage("Inventory part linked to supplier requirement.");
        });
    };

    const submitOffer = async (event) => {
        event.preventDefault();

        if (!requirementId) return;

        await request(async () => {
            await supplierAPI.createOffer(requirementId, {
                ...offer,
                supplierName: offer.supplierName.trim(),
                offeredSpecification: offer.offeredSpecification.trim(),
                specificationCode: offer.specificationCode.trim(),
                offeredQuantity: Number(offer.offeredQuantity),
                unitPrice: Number(offer.unitPrice),
                deliveryCharge: Number(offer.deliveryCharge),
                warrantyTerms: offer.warrantyTerms.trim(),
            });

            setOfferModalOpen(false);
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

            setSelectionModalOpen(false);
            setSelectionReason("");
            setSelectedOfferId("");

            await fetchRequirements();

            setMessage("Supplier offer selected successfully.");
        });
    };

    const selectedOffer = offers.find((item) => (item._id || item.id) === selectedOfferId) || null;

    const money = (value) =>
        Number(value || 0).toLocaleString("en-BD", {
            style: "currency",
            currency: "BDT",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });

    return (
        <main className="warranty-page suppliers-page">
            <div className="warranty-page-inner">

                {/* PAGE HEADER */}
                <header className="warranty-page-header">
                    <div className="warranty-page-heading">
                        <h1>Supplier Quotation Comparison</h1>

                        <p>
                            Manage supplier requirements, review quotations,
                            compare prices and select the most suitable offer.
                        </p>

                        {requirement && (
                            <span className="suppliers-active-meta">
                                Active requirement: {requirement.partName}
                            </span>
                        )}
                    </div>

                    {canSubmitOffers && (
                        <div className="warranty-header-actions">
                            <button
                                type="button"
                                className="warranty-primary-action"
                                onClick={() => {
                                    setError("");
                                    setMessage("");
                                    setRequirementModalOpen(true);
                                }}
                                disabled={loading}
                            >
                                New Requirement
                            </button>
                        </div>
                    )}
                </header>

                {/* NOTIFICATIONS */}
                {error && (
                    <div
                        className="warranty-alert warranty-alert-error"
                        role="alert"
                    >
                        {error}
                    </div>
                )}

                {message && (
                    <div
                        className="warranty-alert warranty-alert-success"
                        role="status"
                    >
                        {message}
                    </div>
                )}

                {/* REQUIREMENT LOOKUP */}
                <section
                    className="customer-panel suppliers-lookup-card"
                >
                    <div className="customer-panel-heading">
                        <div>
                            <h2>Find a Supplier Requirement</h2>
                            <p>
                                Select an existing requirement to review and
                                manage its supplier quotations.
                            </p>
                        </div>

                        <span className="warranty-total-count">
                            {requirements.length} requirements
                        </span>
                    </div>

                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            loadRequirement();
                        }}
                        className="suppliers-requirement-lookup"
                    >
                        <label className="warranty-field">
                            <span>Select requirement <i>*</i></span>

                            <select
                                value={requirementId}
                                onChange={(event) => {
                                    setRequirementId(event.target.value);
                                    setError("");
                                    setMessage("");
                                }}
                                required
                                disabled={loading || requirementsLoading}
                            >
                                <option value="">
                                    {requirementsLoading
                                        ? "Loading requirements..."
                                        : "Choose a supplier requirement"}
                                </option>

                                {requirements.map((item) => (
                                    <option key={item._id} value={item._id}>
                                        {item.partName} — {item.deviceModel}
                                        {" | Qty: "}
                                        {item.requiredQuantity}
                                        {" | "}
                                        {item.status}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <button
                            type="submit"
                            className="warranty-primary-action"
                            disabled={
                                loading ||
                                requirementsLoading ||
                                !requirementId
                            }
                        >
                            {loading ? "Loading…" : "Load"}
                        </button>
                    </form>

                    {!requirementsLoading && requirements.length === 0 && (
                        <div className="suppliers-empty-state">
                            <strong>No supplier requirements yet</strong>
                            <span>
                                Create a new requirement to begin managing
                                supplier quotations.
                            </span>
                        </div>
                    )}
                </section>

                {/* LOADING */}
                {loading && !requirement && (
                    <div className="warranty-loading" role="status">
                        <span
                            className="warranty-loader"
                            aria-hidden="true"
                        />
                        <span>Loading supplier information…</span>
                    </div>
                )}

                {/* EMPTY STATE */}
                {!requirement && !loading && (
                    <section className="customer-panel">
                        <div className="suppliers-empty-state">
                            <strong>No requirement selected</strong>
                            <span>
                                Select a requirement above and click Load
                                Requirement to view its supplier quotations.
                            </span>

                            {canSubmitOffers && (
                                <button
                                    type="button"
                                    className="warranty-primary-action"
                                    onClick={() => {
                                        setError("");
                                        setMessage("");
                                        setRequirementModalOpen(true);
                                    }}
                                >
                                    Create New Requirement
                                </button>
                            )}
                        </div>
                    </section>
                )}

                {requirement && (
                    <>
                        {/* REQUIREMENT OVERVIEW */}
                        <section
                            className="customer-panel"
                        >
                            <div className="customer-panel-heading">
                                <div>
                                    <p className="suppliers-eyebrow">
                                        REQUIREMENT OVERVIEW
                                    </p>
                                    <h2>{requirement.partName}</h2>
                                    <p>{requirement.deviceModel}</p>
                                </div>

                                <span
                                    className={`warranty-status ${
                                        requirement.status === "open"
                                            ? "warranty-status-pending"
                                            : "warranty-status-covered"
                                    }`}
                                >
                                    {requirement.status}
                                </span>
                            </div>

                            <div className="suppliers-overview-grid">
                                <div className="warranty-information-box suppliers-metric-card">
                                    <small>Required quantity</small>
                                    <h2>
                                        {requirement.requiredQuantity}
                                    </h2>
                                </div>

                                <div className="warranty-information-box suppliers-metric-card">
                                    <small>Specification code</small>
                                    <h2 className="suppliers-overview-code">
                                        {requirement.specificationCode}
                                    </h2>
                                </div>

                                <div className="warranty-information-box suppliers-metric-card">
                                    <small>Supplier offers</small>
                                    <h2>{offers.length}</h2>
                                </div>
                            </div>

                            <div className="suppliers-specification">
                                <p className="suppliers-eyebrow">
                                    REQUIRED SPECIFICATION
                                </p>
                                <p>
                                    {requirement.requiredSpecification}
                                </p>
                            </div>

                            <div className="suppliers-specification">
                                <p className="suppliers-eyebrow">LINKED INVENTORY PART</p>
                                {requirement.part ? (
                                    <p>
                                        <strong>{requirement.part.name}</strong> ({requirement.part.partCode})
                                    </p>
                                ) : (
                                    <p>
                                        Not explicitly linked yet. Purchase Orders will try fallback
                                        matching by specification code or exact part name.
                                    </p>
                                )}

                                {canSubmitOffers && inventoryParts.length > 0 && (
                                    <form
                                        onSubmit={handleLinkPart}
                                        className="suppliers-requirement-lookup"
                                        style={{ marginTop: 12 }}
                                    >
                                        <label className="warranty-field">
                                            <span>{requirement.part ? "Update linked part" : "Link inventory part"}</span>
                                            <select
                                                value={linkPartId}
                                                onChange={(event) => setLinkPartId(event.target.value)}
                                                disabled={loading}
                                            >
                                                <option value="">Choose an inventory part</option>
                                                {inventoryParts.map((item) => (
                                                    <option key={item._id} value={item._id}>
                                                        {item.name} ({item.partCode})
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <button
                                            type="submit"
                                            className="warranty-secondary-button"
                                            disabled={
                                                loading ||
                                                !linkPartId ||
                                                linkPartId === (requirement.part?._id || "")
                                            }
                                        >
                                            Save Link
                                        </button>
                                    </form>
                                )}
                            </div>
                        </section>

                        {/* SUPPLIER RESPONSE ACTION */}
                        {canSubmitOffers && requirement.status === "open" && (
                            <section
                                className="customer-panel suppliers-action-card"
                            >
                                <div className="customer-panel-heading">
                                    <div>
                                        <p className="suppliers-eyebrow">
                                            SUPPLIER RESPONSE
                                        </p>
                                        <h2>Submit Supplier Offer</h2>
                                        <p>
                                            Add a supplier quotation against
                                            this requirement.
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        className="warranty-primary-action"
                                        onClick={() => {
                                            setError("");
                                            setMessage("");
                                            setOffer({ ...emptyOffer });
                                            setOfferModalOpen(true);
                                        }}
                                        disabled={loading}
                                    >
                                        Submit Supplier Offer
                                    </button>
                                </div>
                            </section>
                        )}

                        {/* QUOTATION COMPARISON */}
                        <section
                            className="customer-panel"
                        >
                            <div className="customer-panel-heading">
                                <div>
                                    <p className="suppliers-eyebrow">
                                        QUOTATION REVIEW
                                    </p>
                                    <h2>Supplier Offers</h2>
                                    <p>
                                        Compare specifications, offered
                                        quantities, prices and eligibility.
                                    </p>
                                </div>

                                <div className="warranty-header-actions">
                                    <span className="warranty-total-count">
                                        {offers.length} offers
                                    </span>

                                    <button
                                        type="button"
                                        className="warranty-secondary-button"
                                        onClick={compareOffers}
                                        disabled={loading}
                                    >
                                        Refresh Comparison
                                    </button>
                                </div>
                            </div>

                            {offers.length === 0 ? (
                                <div className="suppliers-empty-state">
                                    <strong>No supplier offers yet</strong>
                                    <span>
                                        Submitted supplier quotations will
                                        appear here for comparison.
                                    </span>
                                </div>
                            ) : (
                                <div className="warranty-table-wrap">
                                    <table
                                        className="warranty-table"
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
                                                                className={`warranty-status ${
                                                                    eligible
                                                                        ? "warranty-status-covered"
                                                                        : evaluation.isEligible === false
                                                                            ? "warranty-status-not-covered"
                                                                            : "warranty-status-pending"
                                                                }`}
                                                            >
                                                                {eligible
                                                                    ? "Eligible"
                                                                    : evaluation.isEligible === false
                                                                        ? "Not eligible"
                                                                        : "Not evaluated"}
                                                            </span>

                                                            {evaluation.ineligibilityReasons?.length > 0 && (
                                                                <ul className="suppliers-ineligibility-list">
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

                        {/* MANAGER SELECTION ACTION */}
                        {canSelect &&
                            requirement.status === "open" &&
                            offers.some(
                                (item) =>
                                    (item.evaluation || item).isEligible === true
                            ) && (
                                <section
                                    className="customer-panel suppliers-action-card"
                                >
                                    <div className="customer-panel-heading">
                                        <div>
                                            <p className="suppliers-eyebrow">
                                                MANAGER REVIEW
                                            </p>
                                            <h2>Supplier Selection</h2>
                                            <p>
                                                Choose an eligible offer from
                                                the comparison table and record
                                                your procurement decision.
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            className="warranty-primary-action"
                                            onClick={() => {
                                                setError("");
                                                setMessage("");
                                                setSelectionModalOpen(true);
                                            }}
                                            disabled={
                                                loading ||
                                                !selectedOfferId
                                            }
                                        >
                                            Record Supplier Selection
                                        </button>
                                    </div>

                                    {!selectedOfferId && (
                                        <p className="suppliers-selection-hint">
                                            Select an eligible offer from the
                                            comparison table to continue.
                                        </p>
                                    )}
                                </section>
                            )}

                        {/* SELECTED SUPPLIER SUMMARY */}
                        {selection && (
                            <section className="customer-panel">
                                <div className="customer-panel-heading">
                                    <div>
                                        <p className="suppliers-eyebrow">
                                            FINAL PROCUREMENT DECISION
                                        </p>
                                        <h2>Selected Supplier</h2>
                                        <p>
                                            The supplier selected for this
                                            requirement.
                                        </p>
                                    </div>

                                    <span className="warranty-status warranty-status-covered">
                                        {selection.status || "selected"}
                                    </span>
                                </div>

                                <div className="suppliers-selected-grid">
                                    <div className="warranty-information-box suppliers-metric-card">
                                        <small>Selected supplier</small>
                                        <h2>
                                            {selection.supplierName}
                                        </h2>
                                    </div>

                                    <div className="warranty-information-box suppliers-metric-card">
                                        <small>Selected total cost</small>
                                        <h2>
                                            {money(selection.totalCost)}
                                        </h2>
                                    </div>
                                </div>

                                <div className="suppliers-specification">
                                    <p className="suppliers-eyebrow">
                                        SELECTION REASON
                                    </p>
                                    <p>
                                        {selection.selectionReason}
                                    </p>
                                </div>
                                
                                {!selection.isPartLinked && (
                                    <div className="warranty-alert warranty-alert-error" role="status">
                                        This selected offer is not linked to an inventory part (
                                        {selection.partMatchMethod || "UNLINKED"}). Link the requirement
                                        above so Purchase Orders and Restocking Plans can use it.
                                    </div>
                                )}
                            </section>
                        )}
                    </>
                )}
            </div>

            {/* CREATE REQUIREMENT MODAL */}
            {requirementModalOpen && (
                <div
                    className="warranty-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeRequirementModal();
                        }
                    }}
                >
                    <section
                        className="warranty-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="requirement-modal-title"
                    >
                        <form onSubmit={createRequirement}>
                            <header className="warranty-modal-header">
                                <div>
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
                                    className="warranty-modal-close"
                                    onClick={closeRequirementModal}
                                    disabled={loading}
                                    aria-label="Close dialog"
                                >
                                    ×
                                </button>
                            </header>

                            <div className="warranty-modal-body">
                                {error && (
                                    <div
                                        className="warranty-alert warranty-alert-error"
                                        role="alert"
                                    >
                                        {error}
                                    </div>
                                )}

                                <div className="warranty-form-grid">
                                    <label className="warranty-field warranty-field-full">
                                        <span>Linked inventory part (recommended for POs)</span>
                                        <select
                                            name="partId"
                                            value={newRequirement.partId}
                                            onChange={(event) => {
                                                const partId = event.target.value;
                                                const matched = inventoryParts.find(
                                                    (item) => item._id === partId
                                                );
                                                setNewRequirement((current) => ({
                                                    ...current,
                                                    partId,
                                                    partName:
                                                        current.partName || (matched ? matched.name : ""),
                                                    deviceModel:
                                                        current.deviceModel ||
                                                        (matched?.compatibleModels?.[0] || ""),
                                                }));
                                            }}
                                            disabled={loading || inventoryPartsLoading}
                                        >
                                            <option value="">
                                                {inventoryPartsLoading
                                                    ? "Loading inventory parts..."
                                                    : "Not linked (optional)"}
                                            </option>
                                            {inventoryParts.map((item) => (
                                                <option key={item._id} value={item._id}>
                                                    {item.name} ({item.partCode})
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="warranty-field">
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

                                    <label className="warranty-field">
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

                                    <label className="warranty-field warranty-field-full">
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

                                    <label className="warranty-field">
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

                                    <label className="warranty-field">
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
                                    className="warranty-information-box suppliers-modal-note"
                                >
                                    <strong>Requirement information</strong>
                                    <p>
                                        Supplier offers will be evaluated against
                                        the specification and quantity entered here.
                                        Check these details before creating the requirement.
                                    </p>
                                </div>
                            </div>

                            <footer className="warranty-modal-footer">
                                <button
                                    type="button"
                                    className="warranty-secondary-button"
                                    onClick={closeRequirementModal}
                                    disabled={loading}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="warranty-primary-action"
                                    disabled={loading}
                                >
                                    {loading ? "Creating…" : "Create"}
                                </button>
                            </footer>
                        </form>
                    </section>
                </div>
            )}

            {/* SUBMIT SUPPLIER OFFER MODAL */}
            {offerModalOpen && (
                <div
                    className="warranty-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeOfferModal();
                        }
                    }}
                >
                    <section
                        className="warranty-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="offer-modal-title"
                    >
                        <form onSubmit={submitOffer}>
                            <header className="warranty-modal-header">
                                <div>
                                    <h2 id="offer-modal-title">
                                        Submit Supplier Offer
                                    </h2>
                                    <p>
                                        Enter the supplier's quotation for{" "}
                                        <strong>{requirement.partName}</strong>.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    className="warranty-modal-close"
                                    onClick={closeOfferModal}
                                    disabled={loading}
                                    aria-label="Close dialog"
                                >
                                    ×
                                </button>
                            </header>

                            <div className="warranty-modal-body">
                                {error && (
                                    <div
                                        className="warranty-alert warranty-alert-error"
                                        role="alert"
                                    >
                                        {error}
                                    </div>
                                )}

                                <div className="warranty-form-grid">
                                    <label className="warranty-field">
                                        <span>Supplier name <i>*</i></span>
                                        <input
                                            autoFocus
                                            name="supplierName"
                                            value={offer.supplierName}
                                            onChange={updateOffer}
                                            placeholder="Enter supplier name"
                                            maxLength={150}
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Offered specification <i>*</i></span>
                                        <input
                                            name="offeredSpecification"
                                            value={offer.offeredSpecification}
                                            onChange={updateOffer}
                                            placeholder="Enter offered specification"
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Specification code <i>*</i></span>
                                        <input
                                            name="specificationCode"
                                            value={offer.specificationCode}
                                            onChange={updateOffer}
                                            placeholder="Enter specification code"
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Offered quantity <i>*</i></span>
                                        <input
                                            type="number"
                                            name="offeredQuantity"
                                            min="1"
                                            step="1"
                                            value={offer.offeredQuantity}
                                            onChange={updateOffer}
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Unit price (BDT) <i>*</i></span>
                                        <input
                                            type="number"
                                            name="unitPrice"
                                            min="0"
                                            step="0.01"
                                            value={offer.unitPrice}
                                            onChange={updateOffer}
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Delivery charge (BDT) <i>*</i></span>
                                        <input
                                            type="number"
                                            name="deliveryCharge"
                                            min="0"
                                            step="0.01"
                                            value={offer.deliveryCharge}
                                            onChange={updateOffer}
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Expected delivery date <i>*</i></span>
                                        <input
                                            type="date"
                                            name="expectedDeliveryDate"
                                            value={offer.expectedDeliveryDate}
                                            onChange={updateOffer}
                                            required
                                            disabled={loading}
                                        />
                                    </label>

                                    <label className="warranty-field">
                                        <span>Warranty terms <i>*</i></span>
                                        <input
                                            name="warrantyTerms"
                                            value={offer.warrantyTerms}
                                            onChange={updateOffer}
                                            placeholder="Enter warranty terms"
                                            required
                                            disabled={loading}
                                        />
                                    </label>
                                </div>

                                <div
                                    className="warranty-information-box suppliers-modal-note"
                                >
                                    <strong>Quotation reminder</strong>
                                    <p>
                                        Check the offered specification and quantity
                                        carefully. The system evaluates the offer
                                        against the original requirement.
                                    </p>
                                </div>
                            </div>

                            <footer className="warranty-modal-footer">
                                <button
                                    type="button"
                                    className="warranty-secondary-button"
                                    onClick={closeOfferModal}
                                    disabled={loading}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="warranty-primary-action"
                                    disabled={loading}
                                >
                                    {loading ? "Submitting…" : "Submit"}
                                </button>
                            </footer>
                        </form>
                    </section>
                </div>
            )}

            {/* RECORD SUPPLIER SELECTION MODAL */}
            {selectionModalOpen && (
                <div
                    className="warranty-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeSelectionModal();
                        }
                    }}
                >
                    <section
                        className="warranty-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="selection-modal-title"
                    >
                        <form onSubmit={selectOffer}>
                            <header className="warranty-modal-header">
                                <div>
                                    <p className="warranty-modal-eyebrow">
                                        MANAGER REVIEW
                                    </p>
                                    <h2 id="selection-modal-title">
                                        Record Supplier Selection
                                    </h2>
                                    <p>
                                        Confirm the selected supplier and
                                        document the reason for your decision.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    className="warranty-modal-close"
                                    onClick={closeSelectionModal}
                                    disabled={loading}
                                    aria-label="Close dialog"
                                >
                                    ×
                                </button>
                            </header>

                            <div className="warranty-modal-body">
                                {error && (
                                    <div
                                        className="warranty-alert warranty-alert-error"
                                        role="alert"
                                    >
                                        {error}
                                    </div>
                                )}

                                {selectedOffer ? (
                                    <div className="suppliers-selection-preview">
                                        <p className="suppliers-eyebrow">
                                            SELECTED QUOTATION
                                        </p>

                                        <div className="suppliers-selection-preview-grid">
                                            <div>
                                                <small>Supplier</small>
                                                <strong>
                                                    {selectedOffer.supplierName}
                                                </strong>
                                            </div>

                                            <div>
                                                <small>Total cost</small>
                                                <strong>
                                                    {money(
                                                        (selectedOffer.evaluation || selectedOffer).totalCost
                                                    )}
                                                </strong>
                                            </div>

                                            <div>
                                                <small>Offered quantity</small>
                                                <strong>
                                                    {selectedOffer.offeredQuantity}
                                                </strong>
                                            </div>

                                            <div>
                                                <small>Specification code</small>
                                                <strong>
                                                    {selectedOffer.specificationCode}
                                                </strong>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="warranty-alert warranty-alert-error" role="alert">
                                        Please select an eligible supplier offer
                                        from the comparison table first.
                                    </div>
                                )}

                                <label className="warranty-field">
                                    <span>Selection reason <i>*</i></span>

                                    <textarea
                                        rows={5}
                                        value={selectionReason}
                                        onChange={(event) =>
                                            setSelectionReason(event.target.value)
                                        }
                                        minLength={10}
                                        maxLength={1000}
                                        placeholder="Explain why this supplier was selected."
                                        required
                                        disabled={loading}
                                    />

                                    <small>
                                        {selectionReason.trim().length} characters.
                                        Minimum 10 characters.
                                    </small>
                                </label>
                            </div>

                            <footer className="warranty-modal-footer">
                                <button
                                    type="button"
                                    className="warranty-secondary-button"
                                    onClick={closeSelectionModal}
                                    disabled={loading}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="warranty-primary-action"
                                    disabled={
                                        loading ||
                                        !selectedOfferId ||
                                        !selectedOffer ||
                                        selectionReason.trim().length < 10
                                    }
                                >
                                    {loading
                                        ? "Confirming…"
                                        : "Confirm Supplier Selection"}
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