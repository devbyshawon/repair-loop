import { useEffect, useState } from 'react';
import { caseRequest as api } from './featureApi';

const money = value => new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', maximumFractionDigits: 2 }).format(value || 0);

function useCaseAction(onUpdate, onBusyChange) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async action => {
    setError(''); setBusy(true); onBusyChange(true);
    try { onUpdate(await action()); return true; }
    catch (err) { setError(err.message); return false; }
    finally { setBusy(false); onBusyChange(false); }
  };
  return { busy, error, setError, run };
}

export function AiPanel({ record, onUpdate, disabled, onBusyChange, onDraftChange }) {
  const [items, setItems] = useState(() => (record.aiSuggestions || []).map(item => ({ ...item })));
  const [selected, setSelected] = useState(record.aiPhotoId || record.conditionPhotos?.[0]?._id || '');
  const [replace, setReplace] = useState(false);
  const [dirty, setDirty] = useState(false);
  const { busy, error, setError, run } = useCaseAction(onUpdate, onBusyChange);
  const blocked = busy || disabled || !record.canAnalysePhoto;
  const needsReplace = !!record.aiAnalysedAt || items.length > 0;
  const canRun = !blocked && !dirty && (!needsReplace || replace);
  const analyse = async body => {
    body.append('expectedVersion', record.__v);
    if (replace) body.append('replaceExisting', 'true');
    await run(() => api(`/cases/${record._id}/analyse-image`, { method: 'POST', body }));
  };
  const upload = async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setError('Use a non-empty JPG, PNG or WebP photo up to 5 MB.'); return;
    }
    const body = new FormData(); body.append('image', file); await analyse(body);
  };
  const update = (index, key, value) => {
    setItems(previous => previous.map((item, i) => i === index ? { ...item, [key]: value } : item));
    setDirty(true); onDraftChange(true);
  };
  const saveReview = async () => {
    const saved = await run(() => api(`/cases/${record._id}/ai-suggestions`, { method: 'PATCH', body: JSON.stringify({
      expectedVersion: record.__v, analysisId: record.aiAnalysisId,
      suggestions: items.map(({ _id, label, decision }) => ({ _id, label, decision })),
    }) }));
    if (saved) onDraftChange(false);
  };
  return <section className="ai-card"><p className="eyebrow">GEMINI ASSIST</p><h2>Visual damage check</h2>
    <p>AI describes visible evidence only. Verify every observation physically before accepting it.</p>
    {error && <div className="notice" role="alert">{error}</div>}
    {record.aiAnalysedAt && <p role="status">Analysis saved · {new Date(record.aiAnalysedAt).toLocaleString()}</p>}
    {record.canAnalysePhoto && <>
      {needsReplace && <label className="check"><input type="checkbox" checked={replace} disabled={blocked || dirty} onChange={event => setReplace(event.target.checked)}/><span>Replace previous observations and review decisions with a new analysis</span></label>}
      {!!record.conditionPhotos?.length && <><label><span>Saved condition photo</span><select disabled={!canRun} value={selected} onChange={event => setSelected(event.target.value)}>{record.conditionPhotos.map(photo => <option key={photo._id} value={photo._id}>{photo.filename}</option>)}</select></label>
        <button type="button" className="primary" disabled={!canRun || !selected} onClick={() => { const body = new FormData(); body.append('photoId', selected); analyse(body); }}>{busy ? 'Working…' : 'Analyse saved photo'}</button></>}
      <label className="analysis-upload"><span>Or upload a photo for analysis</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={!canRun}/></label>
      <p><small>An analysis upload saves observations only. Permanent condition photos are attached during intake.</small></p>
    </>}
    {!record.canAnalysePhoto && <p>Saved analysis is read-only after quotation or case closure.</p>}
    {record.aiAnalysedAt && !items.length && <p>No useful visible-damage observations were returned. Complete a physical inspection.</p>}
    {items.map((item, index) => <div className="suggestion" key={item._id}>
      <Field label={`Observation ${index + 1}`} area maxLength={2000} value={item.label} onChange={value => update(index, 'label', value)} disabled={blocked}/>
      <p><small>Model confidence: {item.confidence}. {item.reviewed ? 'Review saved.' : 'Pending human review.'}</small></p>
      {item.originalLabel !== item.label && <p><small>Original: {item.originalLabel}</small></p>}
      <label><span>Human review decision</span><select value={item.decision} onChange={event => update(index, 'decision', event.target.value)} disabled={blocked}><option value="Pending">Pending</option><option value="Accepted">Accept observation</option><option value="Rejected">Reject observation</option></select></label>
    </div>)}
    {record.canAnalysePhoto && !!items.length && <button type="button" className="primary" disabled={blocked || !dirty || items.some(item => !item.label.trim())} onClick={saveReview}>{busy ? 'Saving…' : 'Save review'}</button>}
  </section>;
}

export function QuotationPanel({ record, onUpdate, disabled, onBusyChange }) {
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const { busy, error, run } = useCaseAction(onUpdate, onBusyChange);
  const quotes = record.quotations || [];
  const latest = quotes[quotes.length - 1];
  const unreviewed = record.aiSuggestions?.some(item => !item.reviewed || item.decision === 'Pending');
  const blocked = disabled || busy;
  const issue = async body => run(() => api(`/cases/${record._id}/quotation`, { method: 'POST', body: JSON.stringify({ ...body, expectedVersion: record.__v }) }));
  const respond = async decision => run(() => api(`/cases/${record._id}/quotation/${latest.version}/respond`, { method: 'POST', body: JSON.stringify({ expectedVersion: record.__v, decision, reason, ...(record.recordingWalkInDecision ? { customerConfirmed: confirmed } : {}) }) }));
  return <section className="panel quotes"><div className="panel-head"><div><p className="eyebrow">QUOTATION & CUSTOMER DECISION</p><h2>Repair quotation</h2></div><span className="status">{record.status}</span></div>
    {error && <div className="notice" role="alert">{error}</div>}
    {record.canIssueQuotation && <>
      {unreviewed && <p role="status">Complete and save every AI observation review before issuing a quotation.</p>}
      {latest && !editing && <button className="secondary" type="button" disabled={blocked || unreviewed} onClick={() => setEditing(true)}>Issue revised quotation</button>}
      {(!latest || editing) && <QuotationEditor data={record} busy={blocked || unreviewed} issue={issue} cancel={latest ? () => setEditing(false) : null}/>}
    </>}
    {!quotes.length && !record.canIssueQuotation && <p>No quotation has been issued.</p>}
    {[...quotes].reverse().map(quote => {
      const current = quote.version === latest.version;
      const expired = quote.status === 'Pending' && new Date(quote.validUntil).getTime() <= now;
      return <article className="quote-version" key={quote.version}><div className="panel-head"><div><span className="pill">VERSION {quote.version}{!current ? ' · HISTORY' : ''}</span><h3>{money(quote.total)}</h3></div><span className="status">{expired ? 'Expired' : quote.status}</span></div>
        <p><b>Repair scope:</b> {quote.scope}</p>
        <div className="quote-table"><table><thead><tr><th>Description</th><th>Type</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{quote.items.map((item, index) => <tr key={index}><td>{item.description}</td><td>{item.type}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(Math.round(item.unitPrice * 100) * item.quantity / 100)}</td></tr>)}</tbody></table></div>
        <p><b>Agreed warranty duration:</b> {quote.warrantyDurationDays === null || quote.warrantyDurationDays === undefined ? 'Recorded in text terms' : `${quote.warrantyDurationDays} days`}</p><p><b>Valid until:</b> {new Date(quote.validUntil).toLocaleString()}</p><p><b>Warranty:</b> {quote.warrantyTerms}</p>
        {quote.respondedAt && <p><small>Decision recorded: {new Date(quote.respondedAt).toLocaleString()} · {quote.decisionSource || 'Earlier record'}</small></p>}
        {quote.decisionNote && <p><b>Decision note:</b> {quote.decisionNote}</p>}
        {current && quote.status === 'Accepted' && <p className="saved-info">This version is accepted. New scope, terms or prices require a revised quotation and a new customer decision.</p>}
        {current && quote.status === 'Rejected' && <p className="notice">Quotation rejected. Repair work is not approved. A manager can issue a revised proposal.</p>}
        {current && record.canRespondQuotation && <>
          {expired && <p className="notice">This quotation has expired. A revised quotation is required before acceptance.</p>}
          {record.recordingWalkInDecision && <><p>Walk-in case: record only a decision actually communicated by this customer.</p><label className="check"><input type="checkbox" checked={confirmed} disabled={blocked} onChange={event => setConfirmed(event.target.checked)}/><span>The customer communicated this decision to me</span></label></>}
          <Field label={record.recordingWalkInDecision ? 'Customer communication note (required)' : 'Your decision note (optional)'} area maxLength={2000} value={reason} onChange={setReason} disabled={blocked}/>
          <div className="form-actions"><button className="secondary" type="button" disabled={blocked || (record.recordingWalkInDecision && (!confirmed || !reason.trim()))} onClick={() => respond('Rejected')}>Reject quotation</button><button className="primary" type="button" disabled={blocked || expired || (record.recordingWalkInDecision && (!confirmed || !reason.trim()))} onClick={() => respond('Accepted')}>Accept quotation</button></div>
        </>}
      </article>;
    })}
  </section>;
}

function Field({ label, value, onChange, area, ...props }) { return <label><span>{label}</span>{area ? <textarea value={value} onChange={event => onChange(event.target.value)} {...props}/> : <input value={value} onChange={event => onChange(event.target.value)} {...props}/>}</label>; }
function Select({ label, value, onChange, options }) { return <label><span>{label}</span><select value={value} onChange={event => onChange(event.target.value)}>{options.map(value => <option key={value}>{value}</option>)}</select></label>; }
function QuotationEditor({ data, busy, issue, cancel }) {
  const latest = data.quotations?.[data.quotations.length - 1];
  const [items, setItems] = useState(() => latest?.items?.length ? latest.items.map(item => ({ description: item.description, type: item.type, quantity: item.quantity, unitPrice: item.unitPrice })) : data.warrantyFollowup?.mode === 'Covered' ? data.warrantyFollowup.coveredItems.map(({ description, type, quantity }) => ({ description, type, quantity, unitPrice: 0 })) : [
    { description: 'Required replacement part', type: 'Part', quantity: 1, unitPrice: data.diagnosis?.estimatedParts || 0 },
    { description: 'Repair labour', type: 'Labour', quantity: 1, unitPrice: data.diagnosis?.estimatedLabour || 0 }
  ]);
  const [scope, setScope] = useState(latest?.scope || data.diagnosis?.recommendedWork || '');
  const [warranty, setWarranty] = useState(latest?.warrantyTerms || (data.warrantyFollowup ? 'Follow-up under the original claim; this does not restart the original warranty period.' : '90 days warranty on completed repair work.'));
  const [duration, setDuration] = useState(latest?.warrantyDurationDays ?? (data.warrantyFollowup ? 0 : 90));
  const [validUntil, setValidUntil] = useState(() => { const date = new Date(Date.now() + 7 * 86400000); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });
  const updateItem = (index, key, value) => setItems(previous => previous.map((item, i) => i === index ? { ...item, [key]: value } : item));
  const total = items.reduce((sum, item) => sum + Math.round(Number(item.unitPrice || 0) * 100) * Number(item.quantity || 0), 0) / 100;
  const submit = async event => {
    event.preventDefault();
    await issue({ scope, warrantyTerms: warranty, warrantyDurationDays: duration === '' ? null : Number(duration), validUntil: new Date(`${validUntil}T23:59:59.999`).toISOString(), items: items.map(item => ({ ...item, quantity: Number(item.quantity), unitPrice: Number(item.unitPrice) })) });
  };
  return <form onSubmit={submit} className="form-card compact" style={{ marginTop: 20 }}><fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <h3>{latest ? `Propose version ${latest.version + 1}` : 'Prepare quotation'}</h3>
    <p>First save physical receipt, condition, and diagnostic findings in Assessment. Each revision requires a fresh customer decision; earlier versions stay in the history.</p>
    <Field label="Repair scope" area value={scope} onChange={setScope} required maxLength={4000}/>
    {items.map((item, index) => <div key={index} style={{ padding: '16px 0', borderBottom: '1px solid #ead6c7' }}>
      <Field label={`Item ${index + 1}: description`} value={item.description} onChange={value => updateItem(index, 'description', value)} required maxLength={500}/>
      <div className="grid three"><Select label="Type" value={item.type} onChange={value => updateItem(index, 'type', value)} options={['Part', 'Labour']}/><Field label="Quantity" type="number" min="1" max="1000000" step="1" required value={item.quantity} onChange={value => updateItem(index, 'quantity', value)}/><Field label="Unit price (BDT)" type="number" min="0" max="1000000000" step="0.01" required value={item.unitPrice} onChange={value => updateItem(index, 'unitPrice', value)}/></div>
      <button type="button" className="text-btn" disabled={items.length <= 1} onClick={() => setItems(previous => previous.filter((_, i) => i !== index))}>Remove item</button>
    </div>)}
    <button type="button" className="secondary" disabled={items.length >= 50} style={{ marginTop: 16 }} onClick={() => setItems(previous => [...previous, { description: '', type: 'Part', quantity: 1, unitPrice: 0 }])}>+ Add item</button>
    <Field label="Valid through" type="date" value={validUntil} onChange={setValidUntil} required/>
    {data.warrantyFollowup?.mode === 'Covered' && <p className="notice">Covered original work stays at zero charge. Keep those quotation items; quote additional work separately for customer approval.</p>}
    <Field label="Agreed warranty duration (days; 0 means no new warranty)" type="number" min="0" max="1095" step="1" value={duration} onChange={setDuration}/>
    <Field label="Warranty duration and coverage terms" area value={warranty} onChange={setWarranty} required maxLength={4000}/>
    <h3>Total: {money(total)}</h3><div className="form-actions">{cancel && <button type="button" className="secondary" onClick={cancel}>Cancel revision</button>}<button type="submit" className="primary">{busy ? 'Issuing…' : latest ? 'Issue revised quotation' : 'Send for approval'}</button></div>
  </fieldset></form>;
}
