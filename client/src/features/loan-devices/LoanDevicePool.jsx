import { useEffect, useState } from "react";
import API from "../../services/authService";

const categories = ["Smartphone", "Laptop", "Tablet", "Other"];

function LoanDevicePool({ onRequest }) {
    const [devices, setDevices] = useState([]);
    const [category, setCategory] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();

        async function loadDevices() {
            setLoading(true);
            setError("");

            try {
                const response = await API.get("/loan-devices", {
                    params: {
                        status: "Available",
                        ...(category && { category }),
                        ...(search && { search }),
                    },
                    signal: controller.signal,
                });

                const data = response.data;

                if (!data.success) {
                    throw new Error(data.message || "Unable to load devices.");
                }

                if (!controller.signal.aborted) {
                    setDevices(data.devices);
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setError(
                        err.response?.data?.message ||
                        err.message ||
                        "Unable to connect to the server."
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadDevices();
        return () => controller.abort();
    }, [category, search]);

    function handleSearch(event) {
        event.preventDefault();
        setSearch(searchInput.trim());
    }

    return (
        <section className="repair-list-card f4-device-pool">
            <div className="repair-list-heading">
                <div>
                    <h2>Available Loan Devices</h2>
                    <p>
                        Browse temporary replacement devices and review their
                        current condition before submitting a request.
                    </p>
                </div>

                <span className="f4-record-count">
                    {loading ? "Loading..." : `${devices.length} available`}
                </span>
            </div>

            <form className="f4-filter-toolbar" onSubmit={handleSearch}>
                <label className="repair-field f4-category-filter">
                    <span>Device category</span>
                    <select
                        value={category}
                        onChange={(event) => setCategory(event.target.value)}
                    >
                        <option value="">All categories</option>
                        {categories.map((item) => (
                            <option key={item} value={item}>
                                {item}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="repair-field f4-device-search">
                    <span>Search devices</span>
                    <input
                        type="search"
                        placeholder="Name, brand, model or device code"
                        value={searchInput}
                        maxLength={100}
                        onChange={(event) => setSearchInput(event.target.value)}
                    />
                </label>

                <button type="submit" className="repair-primary-btn">
                    Search
                </button>

                {(category || search) && (
                    <button
                        type="button"
                        className="repair-secondary-btn"
                        onClick={() => {
                            setCategory("");
                            setSearch("");
                            setSearchInput("");
                        }}
                    >
                        Clear filters
                    </button>
                )}
            </form>

            {loading ? (
                <div className="repair-empty">
                    <p>Loading available devices...</p>
                </div>
            ) : error ? (
                <div className="repair-alert f4-alert-error" role="alert">
                    {error}
                </div>
            ) : devices.length === 0 ? (
                <div className="repair-empty">
                    <h3>No available devices found</h3>
                    <p>
                        No available devices match your current search or
                        category filter.
                    </p>
                </div>
            ) : (
                <>
                    <div className="f4-device-grid">
                        {devices.map((device) => (
                            <article className="f4-device-card" key={device._id}>
                                <div className="f4-device-card-header">
                                    <div>
                                        <span className="f4-device-code">
                                            {device.deviceCode}
                                        </span>
                                        <h3>{device.name}</h3>
                                    </div>

                                    <span className="repair-status repair-status--approved">
                                        {device.status}
                                    </span>
                                </div>

                                <div className="f4-device-tags">
                                    <span className="f4-device-tag">
                                        {device.category}
                                    </span>
                                    {device.brand && (
                                        <span className="f4-device-tag">
                                            {device.brand}
                                        </span>
                                    )}
                                    {device.model && (
                                        <span className="f4-device-tag">
                                            {device.model}
                                        </span>
                                    )}
                                </div>

                                <div className="f4-device-information">
                                    <div>
                                        <span>Condition</span>
                                        <strong>{device.condition}</strong>
                                    </div>

                                    <div>
                                        <span>Accessories</span>
                                        <strong>
                                            {device.accessories?.length
                                                ? device.accessories.join(", ")
                                                : "None listed"}
                                        </strong>
                                    </div>
                                </div>

                                {device.conditionNotes && (
                                    <p className="f4-device-notes">
                                        {device.conditionNotes}
                                    </p>
                                )}

                                <div className="f4-device-card-footer">
                                    <button
                                        type="button"
                                        className="repair-primary-btn"
                                        disabled={!onRequest}
                                        onClick={() => onRequest?.(device)}
                                    >
                                        {onRequest
                                            ? "Request device"
                                            : "Sign in to request"}
                                    </button>
                                </div>
                            </article>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}

export default LoanDevicePool;