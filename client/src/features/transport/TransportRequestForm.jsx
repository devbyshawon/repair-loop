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
  const [name, setName] = useState(user.fullName || "");
  const [phone, setPhone] = useState(user.phone || "");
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
        contact: {
          name,
          phone,
        },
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
    <section className="repair-list-card">
      <div className="repair-list-heading">
        <h2>Request pickup, delivery or collection</h2>
      </div>

      {!selected ? (
        <div className="repair-alert">
          No eligible device is available for a new transport request. You
          need your own repair case or an approved loan first.
        </div>
      ) : (
        <form className="repair-form-grid" onSubmit={submit}>
          <div className="repair-field f4-field-full">
            <label htmlFor="transport-source">
              Device and transport task
            </label>

            <select
              id="transport-source"
              value={optionKey(selected)}
              disabled={busy}
              onChange={(event) => setSelection(event.target.value)}
              required
            >
              {eligible.map((option) => (
                <option
                  key={optionKey(option)}
                  value={optionKey(option)}
                >
                  {labels[option.type]} · {option.deviceLabel} ·{" "}
                  {option.sourceLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="repair-field">
            <label htmlFor="transport-contact-name">
              Contact name
            </label>

            <input
              id="transport-contact-name"
              type="text"
              value={name}
              required
              minLength={2}
              maxLength={100}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="repair-field">
            <label htmlFor="transport-contact-phone">
              Contact phone
            </label>

            <input
              id="transport-contact-phone"
              type="tel"
              value={phone}
              required
              pattern="\\+?[0-9]{7,15}"
              maxLength={16}
              disabled={busy}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          <div className="f4-field-full">
            <TransportMap
              latitude={latitude}
              longitude={longitude}
              onSelect={selectPoint}
            />
          </div>

          <div className="repair-field">
            <label htmlFor="transport-latitude">
              Pin latitude
            </label>

            <input
              id="transport-latitude"
              type="number"
              value={point.latitude}
              min={-90}
              max={90}
              step="any"
              required
              disabled={busy}
              onChange={(event) =>
                changeCoordinate("latitude", event.target.value)
              }
            />
          </div>

          <div className="repair-field">
            <label htmlFor="transport-longitude">
              Pin longitude
            </label>

            <input
              id="transport-longitude"
              type="number"
              value={point.longitude}
              min={-180}
              max={180}
              step="any"
              required
              disabled={busy}
              onChange={(event) =>
                changeCoordinate("longitude", event.target.value)
              }
            />
          </div>

          <div className="f4-field-full">
            <button
              type="button"
              className="repair-secondary-btn"
              disabled={busy || lookup.pending || !validPin}
              onClick={suggestAddress}
            >
              {lookup.pending
                ? "Looking up address..."
                : "Suggest address from selected pin"}
            </button>
          </div>

          {lookup.error && (
            <div className="repair-alert f4-field-full">
              {lookup.error}
            </div>
          )}

          {lookup.suggestion && (
            <div className="repair-alert f4-field-full">
              Suggested address: {lookup.suggestion}. Confirm or correct
              it below.
            </div>
          )}

          <div className="repair-field f4-field-full">
            <label htmlFor="transport-confirmed-address">
              Confirmed address
            </label>

            <textarea
              id="transport-confirmed-address"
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
          </div>

          <div className="f4-field-full">
            <label className="repair-field">
              <span>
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
                />{" "}
                I confirm this address matches the selected map pin.
              </span>
            </label>
          </div>

          <div className="f4-field-full">
            <button
              type="submit"
              className="repair-primary-btn"
              disabled={
                busy || !confirmed || !validPin || lookup.pending
              }
            >
              Submit transport request
            </button>
          </div>
        </form>
      )}

      {options.some((option) => !option.eligible) && (
        <details>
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