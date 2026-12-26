import { useCallback, useEffect, useRef, useState } from "react";
import API from "../../services/authService";
import TransportMap from "./TransportMap";

const labels = {
    RepairPickup: "Repair-device pickup",
    RepairReturn: "Repair-device return",
    LoanDelivery: "Loan-device delivery",
    LoanCollection: "Loan-device collection",
};

const optionKey = (option) => `${option.type}:${option.sourceId}`;

export default function TransportRequestForm({
    options,
    user,
    busy,
    onRequest,
    onAuthError,
}) {
    const [selection, setSelection] = useState("");
    const [name, setName] = useState(user?.fullName || "");
    const [phone, setPhone] = useState(user?.phone || "");
    const [point, setPoint] = useState({
        latitude: "",
        longitude: "",
    });
    const [address, setAddress] = useState("");
    const [confirmed, setConfirmed] = useState(false);
    const [lookup, setLookup] = useState({
        pending: false,
        suggestion: "",
        error: "",
    });

    const requestRef = useRef(null);

    const eligible = options.filter((option) => option.eligible);

    const selected =
        eligible.find((option) => optionKey(option) === selection) ||
        eligible[0];

    const latitude =
        point.latitude === "" ? null : Number(point.latitude);

    const longitude =
        point.longitude === "" ? null : Number(point.longitude);

    const validPin =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180;

    useEffect(() => () => requestRef.current?.abort(), []);

    const selectPoint = useCallback((pin) => {
        requestRef.current?.abort();

        setPoint({
            latitude: Number(pin.latitude).toFixed(6),
            longitude: Number(pin.longitude).toFixed(6),
        });

        setConfirmed(false);
        setLookup({
            pending: false,
            suggestion: "",
            error: "",
        });
    }, []);

    function changeCoordinate(field, value) {
        requestRef.current?.abort();

        setPoint((current) => ({
            ...current,
            [field]: value,
        }));

        setConfirmed(false);
        setLookup({
            pending: false,
            suggestion: "",
            error: "",
        });
    }

    async function suggestAddress() {
        requestRef.current?.abort();

        const controller = new AbortController();
        requestRef.current = controller;

        setConfirmed(false);
        setLookup({
            pending: true,
            suggestion: "",
            error: "",
        });

        try {
            const response = await API.post(
                "/transport/reverse-geocode",
                { latitude, longitude },
                { signal: controller.signal }
            );

            if (!controller.signal.aborted) {
                setAddress(response.data.address);
                setLookup({
                    pending: false,
                    suggestion: response.data.address,
                    error: "",
                });
            }
        } catch (error) {
            if (controller.signal.aborted) return;

            if ([401, 403].includes(error.response?.status)) {
                onAuthError(error);
            }

            setLookup({
                pending: false,
                suggestion: "",
                error:
                    error.response?.data?.message ||
                    "Address lookup failed. Retry or confirm the address manually.",
            });
        }
    }

    function submit(event) {
        event.preventDefault();

        if (!selected || !validPin || !confirmed) return;

        onRequest(
            {
                type: selected.type,
                sourceId: selected.sourceId,
                contact: { name, phone },
                location: {
                    latitude,
                    longitude,
                    address,
                    confirmed: true,
                },
            },
            () => setConfirmed(false)
        );
    }

    return (
        <section className="customer-panel warranty-request-panel transport-request-section">
            <div className="customer-panel-heading">
                <div>
                    <h2>Request Pickup or Delivery</h2>
                    <p>
                        Submit a transport request for an eligible device.
                    </p>
                </div>
            </div>

            {!selected ? (
                <div className="customer-dashboard-empty transport-empty">
                    <h3>No eligible device available</h3>
                    <p>
                        You need your own repair case or an approved loan
                        before requesting transport.
                    </p>
                </div>
            ) : (
                <form
                    className="warranty-request-form transport-request-form"
                    onSubmit={submit}
                >
                    <section className="warranty-information-box transport-form-section">
                        <h3>Request information</h3>

                        <div className="warranty-form-grid">
                            <label className="warranty-field warranty-field-full">
                                <span>Device and transport task</span>
                                <select
                                    value={optionKey(selected)}
                                    disabled={busy}
                                    required
                                    onChange={(event) =>
                                        setSelection(event.target.value)
                                    }
                                >
                                    {eligible.map((option) => (
                                        <option
                                            key={optionKey(option)}
                                            value={optionKey(option)}
                                        >
                                            {labels[option.type]} · {option.deviceLabel} · {option.sourceLabel}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="warranty-field">
                                <span>Contact name</span>
                                <input
                                    type="text"
                                    value={name}
                                    required
                                    minLength={2}
                                    maxLength={100}
                                    disabled={busy}
                                    onChange={(event) =>
                                        setName(event.target.value)
                                    }
                                />
                            </label>

                            <label className="warranty-field">
                                <span>Contact phone</span>
                                <input
                                    type="tel"
                                    value={phone}
                                    required
                                    pattern="[+]?[0-9]{7,15}"
                                    placeholder="+8801712345678"
                                    title="Enter 7 to 15 digits with an optional leading +"
                                    maxLength={16}
                                    disabled={busy}
                                    onChange={(event) =>
                                        setPhone(event.target.value)
                                    }
                                />
                            </label>
                        </div>
                    </section>

                    <section className="warranty-information-box transport-form-section">
                        <h3>Pickup or delivery location</h3>

                        <p className="transport-form-description">
                            Select your location on the map or enter the
                            coordinates manually.
                        </p>

                        <TransportMap
                            latitude={latitude}
                            longitude={longitude}
                            onSelect={selectPoint}
                        />

                        <div className="warranty-form-grid transport-coordinate-grid">
                            <label className="warranty-field">
                                <span>Latitude</span>
                                <input
                                    type="number"
                                    value={point.latitude}
                                    min={-90}
                                    max={90}
                                    step="any"
                                    required
                                    disabled={busy}
                                    onChange={(event) =>
                                        changeCoordinate(
                                            "latitude",
                                            event.target.value
                                        )
                                    }
                                />
                            </label>

                            <label className="warranty-field">
                                <span>Longitude</span>
                                <input
                                    type="number"
                                    value={point.longitude}
                                    min={-180}
                                    max={180}
                                    step="any"
                                    required
                                    disabled={busy}
                                    onChange={(event) =>
                                        changeCoordinate(
                                            "longitude",
                                            event.target.value
                                        )
                                    }
                                />
                            </label>
                        </div>

                        <div>
                            <button
                                type="button"
                                className="warranty-secondary-button"
                                disabled={
                                    busy || lookup.pending || !validPin
                                }
                                onClick={suggestAddress}
                            >
                                {lookup.pending
                                    ? "Looking up address..."
                                    : "Suggest address from selected pin"}
                            </button>
                        </div>

                        {lookup.error && (
                            <div className="warranty-alert warranty-alert-error">
                                {lookup.error}
                            </div>
                        )}

                        {lookup.suggestion && (
                            <div className="warranty-alert warranty-alert-info">
                                Suggested address: {lookup.suggestion}.
                                Confirm or correct it below.
                            </div>
                        )}

                        <label className="warranty-field">
                            <span>Confirmed address</span>
                            <textarea
                                value={address}
                                required
                                rows={3}
                                maxLength={1000}
                                disabled={busy || lookup.pending}
                                onChange={(event) => {
                                    setAddress(event.target.value);
                                    setConfirmed(false);
                                }}
                            />
                        </label>

                        <label className="warranty-checkbox transport-confirm-label">
                            <input
                                type="checkbox"
                                required
                                checked={confirmed}
                                disabled={
                                    busy ||
                                    !validPin ||
                                    !address.trim() ||
                                    lookup.pending
                                }
                                onChange={(event) =>
                                    setConfirmed(event.target.checked)
                                }
                            />
                            <span>
                                I confirm this address matches the selected
                                map pin.
                            </span>
                        </label>
                    </section>

                    <div className="warranty-form-actions transport-form-footer">
                        <button
                            type="submit"
                            className="warranty-primary-action"
                            disabled={
                                busy ||
                                !confirmed ||
                                !validPin ||
                                lookup.pending
                            }
                        >
                            {busy
                                ? "Submitting..."
                                : "Submit transport request"}
                        </button>
                    </div>
                </form>
            )}

            {options.some((option) => !option.eligible) && (
                <details className="transport-unavailable-details">
                    <summary>
                        Why other devices or tasks are unavailable
                    </summary>
                    <div>
                        {options
                            .filter((option) => !option.eligible)
                            .map((option) => (
                                <p key={optionKey(option)}>
                                    <strong>
                                        {labels[option.type]} · {option.deviceLabel}:
                                    </strong>{" "}
                                    {option.reason}
                                </p>
                            ))}
                    </div>
                </details>
            )}
        </section>
    );
}