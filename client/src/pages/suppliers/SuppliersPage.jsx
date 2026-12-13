import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getSession } from "../../utils/authSession";
import { supplierAPI } from "../../services/authService";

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
    const [offer, setOffer] = useState(emptyOffer);
    const [selectedOfferId, setSelectedOfferId] = useState("");
    const [selectionReason, setSelectionReason] = useState("");
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const request = async (action) => {
        setLoading(true);
        setError("");
        setMessage("");

        try {
            await action();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "The request could not be completed."
            );
        } finally {
            setLoading(false);
        }
    };

    const loadRequirement = async (id = requirementId) => {
        if (!id.trim()) {
            setError("Enter a requirement ID first.");
            return;
        }

        await request(async () => {
            const [requirementResponse, offersResponse, selectionResponse] =
                await Promise.all([
                    supplierAPI.getRequirement(id.trim()),
                    supplierAPI.getOffers(id.trim()),
                    supplierAPI.getSelection(id.trim()),
                ]);

            setRequirement(requirementResponse.data.data);
            setOffers(offersResponse.data.data.offers || []);
            setSelection(selectionResponse.data.data || null);
            setRequirementId(id.trim());
            setMessage("Requirement and supplier offers loaded.");
        });
    };

    useEffect(() => {
        const id = searchParams.get("id");
        if (id) loadRequirement(id);
    }, []);

    const updateOffer = (event) => {
        setOffer({ ...offer, [event.target.name]: event.target.value });
    };

    const submitOffer = async (event) => {
        event.preventDefault();

        await request(async () => {
            await supplierAPI.createOffer(requirementId, {
                ...offer,
                offeredQuantity: Number(offer.offeredQuantity),
                unitPrice: Number(offer.unitPrice),
                deliveryCharge: Number(offer.deliveryCharge),
            });

            setOffer(emptyOffer);
            setMessage("Supplier offer submitted.");
            await loadRequirementAfterAction();
        });
    };

    const loadRequirementAfterAction = async () => {
        const [requirementResponse, offersResponse] = await Promise.all([
            supplierAPI.getRequirement(requirementId),
            supplierAPI.getOffers(requirementId),
        ]);
        setRequirement(requirementResponse.data.data);
        setOffers(offersResponse.data.data.offers || []);
    };

    const compareOffers = async () => {
        await request(async () => {
            const response = await supplierAPI.compareOffers(requirementId);
            setOffers(response.data.data.offers || []);
            setMessage("Offer comparison refreshed.");
        });
    };

    const selectOffer = async (event) => {
        event.preventDefault();

        await request(async () => {
            await supplierAPI.selectOffer(requirementId, {
                selectedOfferId,
                selectionReason,
            });

            const response = await supplierAPI.getSelection(requirementId);
            setSelection(response.data.data || null);
            setMessage("Supplier offer selected successfully.");
        });
    };

    const money = (value) =>
        Number(value || 0).toLocaleString("en-BD", {
            style: "currency",
            currency: "BDT",
        });

    return (
        <div className="dashboard-page">
            <h1>Supplier Quotation Comparison</h1>
            <p className="dashboard-subtitle">
                Review supplier offers, compare eligibility and select the best offer.
            </p>

            <section className="dashboard-card">
                <form onSubmit={(event) => {
                    event.preventDefault();
                    loadRequirement();
                }}>
                    <div className="dashboard-field">
                        <label>Supplier Requirement ID</label>
                        <input className="dashboard-input"
                            value={requirementId}
                            onChange={(event) => setRequirementId(event.target.value)}
                            placeholder="Enter requirement ID"
                            required />
                    </div>
                    <button className="dashboard-button" disabled={loading}>
                        {loading ? "Loading..." : "Load Requirement"}
                    </button>
                </form>
            </section>

            {error && <div className="dashboard-message dashboard-error">{error}</div>}
            {message && <div className="dashboard-message">{message}</div>}

            {requirement && (
                <>
                    <section className="dashboard-card" style={{ marginTop: 20 }}>
                        <h2>Requirement Details</h2>
                        <p><strong>Part:</strong> {requirement.partName}</p>
                        <p><strong>Device:</strong> {requirement.deviceModel}</p>
                        <p><strong>Specification:</strong> {requirement.requiredSpecification}</p>
                        <p><strong>Specification Code:</strong> {requirement.specificationCode}</p>
                        <p><strong>Quantity:</strong> {requirement.requiredQuantity}</p>
                        <p><strong>Status:</strong> {requirement.status}</p>
                    </section>

                    {canSubmitOffers && requirement.status === "open" && (
                        <section className="dashboard-card" style={{ marginTop: 20 }}>
                            <h2>Submit Supplier Offer</h2>
                            <form onSubmit={submitOffer}>
                                {[
                                    ["supplierName", "Supplier Name", "text"],
                                    ["offeredSpecification", "Offered Specification", "text"],
                                    ["specificationCode", "Specification Code", "text"],
                                    ["offeredQuantity", "Offered Quantity", "number"],
                                    ["unitPrice", "Unit Price (BDT)", "number"],
                                    ["deliveryCharge", "Delivery Charge (BDT)", "number"],
                                    ["expectedDeliveryDate", "Expected Delivery Date", "date"],
                                    ["warrantyTerms", "Warranty Terms", "text"],
                                ].map(([name, label, type]) => (
                                    <div className="dashboard-field" key={name}>
                                        <label>{label}</label>
                                        <input
                                            className="dashboard-input"
                                            type={type}
                                            name={name}
                                            value={offer[name]}
                                            onChange={updateOffer}
                                            min={type === "number" ? (name === "offeredQuantity" ? "1" : "0") : undefined}
                                            step={type === "number" && name !== "offeredQuantity" ? "0.01" : undefined}
                                            required
                                        />
                                    </div>
                                ))}

                                <button className="dashboard-button" disabled={loading}>
                                    Submit Offer
                                </button>
                            </form>
                        </section>
                    )}

                    <section className="dashboard-card" style={{ marginTop: 20 }}>
                        <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            flexWrap: "wrap",
                        }}>
                            <h2>Supplier Offers ({offers.length})</h2>
                            <button className="dashboard-button"
                                onClick={compareOffers} disabled={loading}>
                                Compare Offers
                            </button>
                        </div>

                        {offers.length === 0 ? (
                            <p>No supplier offers have been submitted yet.</p>
                        ) : (
                            <div className="dashboard-table-wrap">
                                <table className="dashboard-table">
                                    <thead>
                                        <tr>
                                            <th>Supplier</th>
                                            <th>Specification</th>
                                            <th>Quantity</th>
                                            <th>Unit Price</th>
                                            <th>Delivery</th>
                                            <th>Total Cost</th>
                                            <th>Eligibility</th>
                                            {canSelect && <th>Select</th>}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {offers.map((item) => {
                                            const evaluation = item.evaluation || item;
                                            const id = item._id || item.id;

                                            return (
                                                <tr key={id}>
                                                    <td>{item.supplierName}</td>
                                                    <td>{item.offeredSpecification}</td>
                                                    <td>{item.offeredQuantity}</td>
                                                    <td>{money(item.unitPrice)}</td>
                                                    <td>{money(item.deliveryCharge)}</td>
                                                    <td>{money(evaluation.totalCost)}</td>
                                                    <td>
                                                        {evaluation.isEligible === true
                                                            ? "Eligible"
                                                            : evaluation.isEligible === false
                                                                ? "Not eligible"
                                                                : "Not evaluated"}
                                                        {evaluation.ineligibilityReasons?.length > 0 && (
                                                            <ul>
                                                                {evaluation.ineligibilityReasons.map((reason, index) => (
                                                                    <li key={index}>{reason}</li>
                                                                ))}
                                                            </ul>
                                                        )}
                                                    </td>
                                                    {canSelect && (
                                                        <td>
                                                            <input
                                                                type="radio"
                                                                name="selectedOffer"
                                                                value={id}
                                                                checked={selectedOfferId === id}
                                                                onChange={() => setSelectedOfferId(id)}
                                                                disabled={
                                                                    evaluation.isEligible !== true ||
                                                                    requirement.status !== "open"
                                                                }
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

                    {canSelect && requirement.status === "open" && (
                        <section className="dashboard-card" style={{ marginTop: 20 }}>
                            <h2>Record Supplier Selection</h2>
                            <form onSubmit={selectOffer}>
                                <div className="dashboard-field">
                                    <label>Selection Reason (minimum 10 characters)</label>
                                    <textarea className="dashboard-input"
                                        rows={3}
                                        value={selectionReason}
                                        onChange={(event) => setSelectionReason(event.target.value)}
                                        minLength={10}
                                        required />
                                </div>
                                <button className="dashboard-button"
                                    disabled={loading || !selectedOfferId || selectionReason.trim().length < 10}>
                                    Confirm Selection
                                </button>
                            </form>
                        </section>
                    )}

                    {selection && (
                        <section className="dashboard-card" style={{ marginTop: 20 }}>
                            <h2>Selected Supplier</h2>
                            <p><strong>Supplier:</strong> {selection.supplierName}</p>
                            <p><strong>Total Cost:</strong> {money(selection.totalCost)}</p>
                            <p><strong>Reason:</strong> {selection.selectionReason}</p>
                            <p><strong>Status:</strong> {selection.status}</p>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}

export default SuppliersPage;