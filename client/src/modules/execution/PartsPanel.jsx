import { useEffect, useState } from 'react';
import API from '../../services/authService';
const money = value => new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(value || 0);

export default function PartsPanel({ record, disabled, locked, setLocked, onSaved, onError, onDirty }) {
  const [data, setData] = useState({ parts: [], page: 1, total: 0, limit: 25 });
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
    API.get(`/execution/cases/${record._id}/parts`, { params: { search, page, limit: 25 } }).then(response => { if (live) { setData(response.data); setFetchError(''); } }).catch(error => { if (live) setFetchError(error.response?.data?.message || 'Could not load shared inventory. Try refreshing the case.'); }).finally(() => { if (live) setFetching(false); });
    return () => { live = false; };
  }, [record._id, search, page, tick]);
  const selected = data.parts.find(part => part._id === partId);
  const used = record.execution.partsUsed || [];
  const quote = record.authorisedWork;
  const partLines = (quote?.items || []).map((item, index) => ({ ...item, index, used: used.filter(entry => entry.quotationVersion === quote.version ? entry.quotationItemIndex === index : String(entry.partId) === partId || (entry.approvedDescription || '').trim().toLowerCase().replace(/\s+/g, ' ') === (item.description || '').trim().toLowerCase().replace(/\s+/g, ' ')).reduce((sum, entry) => sum + entry.quantity, 0) })).filter(item => item.type === 'Part');
  const approved = partLines.find(item => item.index === Number(lineIndex));
  const validIssue = Boolean(selected?.compatible && confirmed && lineIndex !== '' && note.trim() && Number.isInteger(Number(quantity)) && Number(quantity) >= 1 && Number(quantity) <= selected.availableQuantity && approved && Number(quantity) <= approved.quantity - approved.used);
  const frozen = locked || disabled || !record.permissions.canConsume || Boolean(pendingRequest);
  function edit(fn) { fn(); onDirty(true); setLocalError(''); }
  function reset() { setPartId(''); setQuantity(1); setLineIndex(''); setNote(''); setConfirmed(false); setLocalError(''); onDirty(false); }
  async function consume() {
    const payload = pendingRequest || { expectedVersion: record.__v, partId, quantity: Number(quantity), quotationVersion: quote?.version, quotationItemIndex: Number(lineIndex), withinApprovedScope: confirmed, scopeNote: note.trim(), operationId: crypto.randomUUID() };
    setPendingRequest(payload); setLocked(true); setLocalError(''); onError('');
    try { const response = await API.post(`/execution/cases/${record._id}/parts/consume`, payload); onDirty(false); onSaved(response.data); }
    catch (error) {
      onError(error);
      if (error.response && error.response.status < 500) setPendingRequest(null);
      else setLocalError('The result is uncertain. Retry this same request, or refresh the case and check recorded consumption before creating another issue.');
    } finally { setLocked(false); }
  }
  async function requestRequote() {
    if (!window.confirm('Pause repair work and parts issues until a revised quotation is issued and accepted through Feature 1?')) return;
    setLocked(true); onError('');
    try { const response = await API.patch(`/execution/cases/${record._id}/requote`, { expectedVersion: record.__v, reason: requoteReason }); onSaved(response.data); }
    catch (error) { onError(error); }
    finally { setLocked(false); }
  }
  return <section className="execution-card parts-panel"><div className="section-title"><div><p className="eyebrow">INVENTORY INTEGRATION</p><h2>Parts compatibility &amp; consumption</h2></div></div>
    <p>Choose a compatible stock part and link it to the accepted quotation. Additional parts outside that approval require a revised quotation.</p>
    {fetchError && <div className="notice ex-error" role="alert">{fetchError}</div>}
    {localError && <div className="notice ex-warning" role="alert">{localError}</div>}
    <fieldset disabled={frozen}>
      <div className="grid two"><label>Search stock<input maxLength="100" placeholder="Part name, code or device model" value={query} onChange={event => setQuery(event.target.value)} /></label><div className="inventory-search"><button type="button" className="secondary" onClick={() => { setFetching(true); setPage(1); setSearch(query.trim()); setTick(value => value + 1); setPartId(''); }}>Search parts</button></div></div>
      <label className="wide">Stock part<select value={partId} onChange={event => edit(() => setPartId(event.target.value))}><option value="">{fetching ? 'Loading inventory…' : 'Choose a stock part'}</option>{data.parts.map(part => <option key={part._id} value={part._id} disabled={!part.compatible || part.availableQuantity < 1}>{part.partCode} · {part.name} · {part.availableQuantity} available{part.compatible ? '' : ' · Incompatible'}</option>)}</select></label>
      {!fetching && !data.parts.length && <p><small>No shared inventory parts found. Ask the Inventory Officer to add compatible stock through Feature 2.</small></p>}
      <div className="pagination"><button type="button" className="text-btn" disabled={page === 1} onClick={() => { setFetching(true); setPage(value => value - 1); setPartId(''); }}>Previous parts</button><small>Page {page} · {data.total} parts</small><button type="button" className="text-btn" disabled={page * 25 >= data.total} onClick={() => { setFetching(true); setPage(value => value + 1); setPartId(''); }}>Next parts</button></div>
      {selected && <p><small>Compatible models: {(selected.compatibleModels || []).join(', ')} · Recorded unit cost: {money(selected.unitCost)} · Available: {selected.availableQuantity}</small></p>}
      <div className="grid two wide"><label>Approved quotation Part line<select value={lineIndex} onChange={event => edit(() => setLineIndex(event.target.value))}><option value="">Choose an approved Part line</option>{partLines.map(item => <option key={item.index} value={item.index}>{item.description} · {item.quantity - item.used} remaining of {item.quantity}</option>)}</select></label><label>Quantity<input type="number" min="1" max={Math.min(selected?.availableQuantity || 1000, approved ? approved.quantity - approved.used : 1000)} step="1" value={quantity} onChange={event => edit(() => setQuantity(event.target.value))} /></label></div>
      {!partLines.length && <p><small>No Part line exists in this quotation. Request a revised quotation through Feature 1 before issuing stock.</small></p>}
      <label className="wide">How this part matches the approved work<textarea maxLength="1000" value={note} onChange={event => edit(() => setNote(event.target.value))} /></label>
      <label className="scope-confirm"><input type="checkbox" checked={confirmed} onChange={event => edit(() => setConfirmed(event.target.checked))} /><span>I confirm this part is within the accepted repair scope.</span></label>
    </fieldset>
    {record.permissions.canConsume && <div className="form-actions"><button type="button" className="text-btn" disabled={locked || Boolean(pendingRequest)} onClick={reset}>Reset selection</button><button type="button" className="primary" disabled={locked || disabled || (!pendingRequest && !validIssue)} onClick={consume}>{locked ? 'Recording…' : pendingRequest ? 'Retry same consumption request' : 'Record parts consumption'}</button></div>}
    {record.permissions.canRequestRequote && <div className="unrepaired-closure"><h3>Work outside the approved scope</h3><p>Pause work before requesting new prices or additional parts. A revised quotation must be accepted through intake before this repair can continue.</p><label>Reason for revised quotation<textarea maxLength="4000" value={requoteReason} onChange={event => setRequoteReason(event.target.value)} /></label><div className="form-actions"><button type="button" className="secondary" disabled={locked || disabled || Boolean(pendingRequest) || Boolean(partId || lineIndex !== '' || note || confirmed || Number(quantity) !== 1) || !requoteReason.trim()} onClick={requestRequote}>Pause for revised quotation</button></div></div>}
    <h3>Recorded consumption</h3>
    {!used.length && <p><small>No parts consumed for this case yet.</small></p>}
    {used.map((entry, index) => <div className="history-entry" key={entry.operationId || index}><p><b>{entry.stockCode} · {entry.partName}</b> · Quantity {entry.quantity} · Unit cost {money(entry.unitCost)}</p><p><small>{entry.consumedAt ? new Date(entry.consumedAt).toLocaleString() : 'Legacy record'} · Quotation {entry.quotationVersion} · {entry.actorName || 'Recorded staff'}</small></p><p>{entry.scopeNote}</p></div>)}
  </section>;
}
