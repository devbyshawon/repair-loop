import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supplierAPI } from "../../services/authService";

export default function NewRequirementPage() {
    const navigate = useNavigate();
    const [form, setForm] = useState({
        partName: "",
        deviceModel: "",
        requiredSpecification: "",
        specificationCode: "",
        requiredQuantity: "1",
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [createdId, setCreatedId] = useState("");

    const update = (event) => {
        setForm({ ...form, [event.target.name]: event.target.value });
    };

    const submit = async (event) => {
        event.preventDefault();
        setLoading(true);
        setError("");

        try {
            const response = await supplierAPI.createRequirement({
                ...form,
                requiredQuantity: Number(form.requiredQuantity),
            });

            const requirement = response.data.data;
            const id = requirement._id || requirement.id;

            setCreatedId(id);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Could not create the supplier requirement."
            );
        } finally {
            setLoading(false);
        }
    };

    if (createdId) {
        return (
            <div className="dashboard-page">
                <h1>Requirement Created</h1>
                <p className="dashboard-subtitle">
                    Your supplier requirement was created successfully.
                </p>
                <section className="dashboard-card">
                    <p><strong>Requirement ID</strong></p>
                    <p>{createdId}</p>
                    <button
                        className="dashboard-button"
                        onClick={() => navigate(`/suppliers?id=${createdId}`)}
                    >
                        Manage Supplier Offers
                    </button>
                </section>
            </div>
        );
    }

    return (
        <div className="dashboard-page">
            <h1>New Supplier Requirement</h1>
            <p className="dashboard-subtitle">
                Specify the spare part or component you need from suppliers.
            </p>

            <section className="dashboard-card">
                {error && <div className="dashboard-message dashboard-error">{error}</div>}

                <form onSubmit={submit}>
                    <div className="dashboard-field">
                        <label>Part Name</label>
                        <input className="dashboard-input" name="partName"
                            value={form.partName} onChange={update} required />
                    </div>

                    <div className="dashboard-field">
                        <label>Device Model</label>
                        <input className="dashboard-input" name="deviceModel"
                            value={form.deviceModel} onChange={update} required />
                    </div>

                    <div className="dashboard-field">
                        <label>Required Specification</label>
                        <textarea className="dashboard-input" name="requiredSpecification"
                            value={form.requiredSpecification} onChange={update}
                            rows={3} required />
                    </div>

                    <div className="dashboard-field">
                        <label>Specification Code</label>
                        <input className="dashboard-input" name="specificationCode"
                            value={form.specificationCode} onChange={update} required />
                    </div>

                    <div className="dashboard-field">
                        <label>Required Quantity</label>
                        <input className="dashboard-input" type="number" min="1"
                            step="1" name="requiredQuantity"
                            value={form.requiredQuantity} onChange={update} required />
                    </div>

                    <button className="dashboard-button" disabled={loading}>
                        {loading ? "Creating..." : "Create Requirement"}
                    </button>
                </form>
            </section>
        </div>
    );
}