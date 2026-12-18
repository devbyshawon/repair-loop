
import { useEffect, useState } from 'react';
import API from '../../services/authService';

const money = value =>
  new Intl.NumberFormat('en-BD', {
    style: 'currency',
    currency: 'BDT',
  }).format(value || 0);

export default function PartsPanel({
  record,
  disabled,
  locked,
  setLocked,
  onSaved,
  onError,
  onDirty,
}) {
  const [data, setData] = useState({
    parts: [],
    page: 1,
    total: 0,
    limit: 25,
  });

  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [partId, setPartId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [lineIndex, setLineIndex] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pendingRequest, setPendingRequest] = useState(null);
  const [localError, setLocalError] = useState('');
  const [requoteReason, setRequoteReason] = useState('');

  useEffect(() => {
    let live = true;

    API.get(`/execution/cases/${record._id}/parts`, {
      params: { search, page, limit: 25 },
    })
      .then(response => {
        if (live) {
          setData(response.data);
          setFetchError('');
        }
      })
      .catch(error => {
        if (live) {
          setFetchError(
            error.response?.data?.message ||
            'Could not load shared inventory. Try refreshing the case.'
          );
        }
      })
      .finally(() => {
        if (live) setFetching(false);
      });

    return () => { live = false; };
  }, [record._id, search, page, tick]);

  const selected = data.parts.find(part => part._id === partId);
  const used = record.execution.partsUsed || [];
  const quote = record.authorisedWork;

  const partLines = (quote?.items || [])
    .map((item, index) => ({
      ...item,
      index,
      used: used
        .filter(entry =>
          entry.quotationVersion === quote.version
            ? entry.quotationItemIndex === index
            : String(entry.partId) === partId ||
              (entry.approvedDescription || '')
                .trim()
                .toLowerCase()
                .replace(/\s+/g, ' ') ===
              (item.description || '')
                .trim()
                .toLowerCase()
                .replace(/\s+/g, ' ')
        )
        .reduce((sum, entry) => sum + entry.quantity, 0),
    }))
    .filter(item => item.type === 'Part');

  const approved = partLines.find(item => item.index === Number(lineIndex));

  const validIssue = Boolean(
    selected?.compatible &&
    confirmed &&
    lineIndex !== '' &&
    note.trim() &&
    Number.isInteger(Number(quantity)) &&
    Number(quantity) >= 1 &&
    Number(quantity) <= selected.availableQuantity &&
    approved &&
    Number(quantity) <= approved.quantity - approved.used
  );

  const frozen =
    locked ||
    disabled ||
    !record.permissions.canConsume ||
    Boolean(pendingRequest);

  function edit(fn) {
    fn();
    onDirty(true);
    setLocalError('');
  }

  function reset() {
    setPartId('');
    setQuantity(1);
    setLineIndex('');
    setNote('');
    setConfirmed(false);
    setLocalError('');
    onDirty(false);
  }

  async function consume() {
    const payload = pendingRequest || {
      expectedVersion: record.__v,
      partId,
      quantity: Number(quantity),
      quotationVersion: quote?.version,
      quotationItemIndex: Number(lineIndex),
      withinApprovedScope: confirmed,
      scopeNote: note.trim(),
      operationId: crypto.randomUUID(),
    };

    setPendingRequest(payload);
    setLocked(true);
    setLocalError('');
    onError('');

    try {
      const response = await API.post(
        `/execution/cases/${record._id}/parts/consume`,
        payload
      );

      onDirty(false);
      onSaved(response.data);
    } catch (error) {
      onError(error);

      if (error.response && error.response.status < 500) {
        setPendingRequest(null);
      } else {
        setLocalError(
          'The result is uncertain. Retry this same request, or refresh the case and check recorded consumption before creating another issue.'
        );
      }
    } finally {
      setLocked(false);
    }
  }

  async function requestRequote() {
    if (
      !window.confirm(
        'Pause repair work and parts issues until a revised quotation is issued and accepted through Feature 1?'
      )
    ) return;

    setLocked(true);
    onError('');

    try {
      const response = await API.patch(
        `/execution/cases/${record._id}/requote`,
        {
          expectedVersion: record.__v,
          reason: requoteReason,
        }
      );

      onSaved(response.data);
    } catch (error) {
      onError(error);
    } finally {
      setLocked(false);
    }
  }

  return (
    <section className="dashboard-card execution-card execution-parts-panel">
      <div className="execution-section-heading">
        <div>
          <p className="execution-eyebrow">INVENTORY INTEGRATION</p>
          <h2>Parts compatibility &amp; consumption</h2>
          <p className="execution-description">
            Issue compatible inventory against a specific item in the accepted quotation.
          </p>
        </div>
        <span className="execution-section-icon">02</span>
      </div>

      <div className="execution-info-banner">
        Parts must match the device and the accepted quotation. Additional
        parts outside the approved scope require a revised quotation.
      </div>

      {fetchError && (
        <div className="dashboard-message dashboard-message-error" role="alert">
          {fetchError}
        </div>
      )}

      {localError && (
        <div className="dashboard-message execution-message-warning" role="alert">
          {localError}
        </div>
      )}

      <fieldset className="execution-fieldset" disabled={frozen}>
        <div className="execution-form-grid execution-form-grid-two">
          <label className="dashboard-field">
            <span>Search inventory</span>
            <input
              className="dashboard-input"
              maxLength="100"
              placeholder="Part name, code or device model"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          </label>

          <div className="execution-field-button">
            <button
              type="button"
              className="dashboard-button dashboard-button-outline"
              onClick={() => {
                setFetching(true);
                setPage(1);
                setSearch(query.trim());
                setTick(value => value + 1);
                setPartId('');
              }}
            >
              Search parts
            </button>
          </div>

          <label className="dashboard-field execution-field-full">
            <span>Available stock part</span>
            <select
              className="dashboard-input"
              value={partId}
              onChange={event => edit(() => setPartId(event.target.value))}
            >
              <option value="">
                {fetching ? 'Loading inventory…' : 'Choose a stock part'}
              </option>
              {data.parts.map(part => (
                <option
                  key={part._id}
                  value={part._id}
                  disabled={!part.compatible || part.availableQuantity < 1}
                >
                  {part.partCode} · {part.name} · {part.availableQuantity} available
                  {part.compatible ? '' : ' · Incompatible'}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!fetching && !data.parts.length && (
          <div className="execution-empty">
            No shared inventory parts found. Ask the Inventory Officer to add
            compatible stock through Feature 2.
          </div>
        )}

        <div className="execution-parts-pagination">
          <button
            type="button"
            className="dashboard-button dashboard-button-ghost"
            disabled={page === 1}
            onClick={() => {
              setFetching(true);
              setPage(value => value - 1);
              setPartId('');
            }}
          >
            Previous
          </button>
          <span>Page {page} · {data.total} parts</span>
          <button
            type="button"
            className="dashboard-button dashboard-button-ghost"
            disabled={page * 25 >= data.total}
            onClick={() => {
              setFetching(true);
              setPage(value => value + 1);
              setPartId('');
            }}
          >
            Next
          </button>
        </div>

        {selected && (
          <div className="execution-stock-details">
            <div>
              <span>Available quantity</span>
              <strong>{selected.availableQuantity}</strong>
            </div>
            <div>
              <span>Recorded unit cost</span>
              <strong>{money(selected.unitCost)}</strong>
            </div>
            <div className="execution-stock-models">
              <span>Compatible models</span>
              <strong>
                {(selected.compatibleModels || []).join(', ') || 'Not specified'}
              </strong>
            </div>
          </div>
        )}

        <div className="execution-form-grid execution-form-grid-two">
          <label className="dashboard-field">
            <span>Approved quotation Part line</span>
            <select
              className="dashboard-input"
              value={lineIndex}
              onChange={event => edit(() => setLineIndex(event.target.value))}
            >
              <option value="">Choose an approved Part line</option>
              {partLines.map(item => (
                <option key={item.index} value={item.index}>
                  {item.description} · {item.quantity - item.used} remaining of {item.quantity}
                </option>
              ))}
            </select>
          </label>

          <label className="dashboard-field">
            <span>Issue quantity</span>
            <input
              className="dashboard-input"
              type="number"
              min="1"
              max={Math.min(
                selected?.availableQuantity || 1000,
                approved ? approved.quantity - approved.used : 1000
              )}
              step="1"
              value={quantity}
              onChange={event => edit(() => setQuantity(event.target.value))}
            />
          </label>

          {!partLines.length && (
            <div className="execution-field-full execution-inline-hint">
              No Part line exists in this quotation. Request a revised
              quotation through Feature 1 before issuing stock.
            </div>
          )}

          <label className="dashboard-field execution-field-full">
            <span>How this part matches the approved work</span>
            <textarea
              className="dashboard-input execution-textarea"
              maxLength="1000"
              placeholder="Explain why this part is required for the approved repair."
              value={note}
              onChange={event => edit(() => setNote(event.target.value))}
            />
          </label>
        </div>

        <label className="execution-confirmation">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={event => edit(() => setConfirmed(event.target.checked))}
          />
          <span>
            I confirm this part is within the accepted repair scope.
          </span>
        </label>
      </fieldset>

      {record.permissions.canConsume && (
        <div className="execution-actions execution-actions-between">
          <button
            type="button"
            className="dashboard-button dashboard-button-ghost"
            disabled={locked || Boolean(pendingRequest)}
            onClick={reset}
          >
            Reset selection
          </button>

          <button
            type="button"
            className="dashboard-button dashboard-button-primary"
            disabled={
              locked ||
              disabled ||
              (!pendingRequest && !validIssue)
            }
            onClick={consume}
          >
            {locked
              ? 'Recording…'
              : pendingRequest
                ? 'Retry same consumption request'
                : 'Record parts consumption'}
          </button>
        </div>
      )}

      {record.permissions.canRequestRequote && (
        <div className="execution-requote-panel">
          <div>
            <p className="execution-eyebrow">SCOPE CHANGE</p>
            <h3>Work outside the approved scope</h3>
            <p>
              Pause work before requesting new prices or additional parts.
              A revised quotation must be accepted through intake before this
              repair can continue.
            </p>
          </div>

          <label className="dashboard-field">
            <span>Reason for revised quotation</span>
            <textarea
              className="dashboard-input execution-textarea"
              maxLength="4000"
              value={requoteReason}
              onChange={event => setRequoteReason(event.target.value)}
            />
          </label>

          <div className="execution-actions">
            <button
              type="button"
              className="dashboard-button dashboard-button-outline"
              disabled={
                locked ||
                disabled ||
                Boolean(pendingRequest) ||
                Boolean(partId || lineIndex !== '' || note || confirmed || Number(quantity) !== 1) ||
                !requoteReason.trim()
              }
              onClick={requestRequote}
            >
              Pause for revised quotation
            </button>
          </div>
        </div>
      )}

      <div className="execution-subsection">
        <div className="execution-subsection-heading">
          <div>
            <h3>Recorded consumption</h3>
            <p>Parts already issued against this repair case.</p>
          </div>
          <span className="execution-count">{used.length}</span>
        </div>

        {!used.length ? (
          <div className="execution-empty">
            No parts have been consumed for this case yet.
          </div>
        ) : (
          <div className="execution-consumption-list">
            {used.map((entry, index) => (
              <article
                className="execution-consumption-item"
                key={entry.operationId || index}
              >
                <div className="execution-consumption-heading">
                  <div>
                    <strong>{entry.stockCode} · {entry.partName}</strong>
                    <small>
                      {entry.consumedAt
                        ? new Date(entry.consumedAt).toLocaleString()
                        : 'Legacy record'}
                    </small>
                  </div>
                  <span className="execution-consumption-quantity">
                    × {entry.quantity}
                  </span>
                </div>

                <div className="execution-consumption-meta">
                  <span>Unit cost: {money(entry.unitCost)}</span>
                  <span>Quotation: {entry.quotationVersion}</span>
                  <span>{entry.actorName || 'Recorded staff'}</span>
                </div>

                <p>{entry.scopeNote}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
