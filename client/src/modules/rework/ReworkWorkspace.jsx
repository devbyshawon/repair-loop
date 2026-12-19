import { useEffect, useState, useSyncExternalStore } from 'react';
import API from '../../services/authService';
import { getSession } from '../../utils/authSession';
import '../../styles/f4f8.css';
import '../execution/execution.css';
import './rework.css';

const subscribe = fn => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); };
const snapshot = () => window.location.hash.startsWith('#case/') ? window.location.hash.slice(6) : '';
const when = value => value ? new Date(value).toLocaleString() : '—';
const money = value => new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(value || 0);
const used = (record, id) => (record.partsUsed || []).filter(row => row.reworkId === record.rework?.id && row.requirementId === id).reduce((sum, row) => sum + row.quantity, 0);
function Checks({ checks }) {
  return <div className="repair-table-wrapper rw-table"><table><thead><tr><th>Check</th><th>Result</th><th>Notes</th></tr></thead><tbody>{checks.map((check, index) => <tr key={index}><td>{check.name}</td><td><strong>{check.result}</strong></td><td className="ex-multiline">{check.notes || '—'}</td></tr>)}</tbody></table></div>;
}
function Technician({ technicians, value, onChange, manager, disabled }) {
  return <label className="repair-field">Responsible technician<select required value={value} disabled={disabled || !manager} onChange={event => onChange(event.target.value)}><option value="">Choose a technician</option>
    {value && !technicians.some(person => person._id === value) && <option value={value}>Current technician (unavailable)</option>}
    {technicians.map(person => <option key={person._id} value={person._id}>{person.fullName}</option>)}</select></label>;
}
function OpenRecord({ record, technicians, mutate, busy }) {
  const [reason, setReason] = useState('');
  const [technicianId, setTechnicianId] = useState(record.assignedTechnician);
  return <section className="repair-list-card f4-rework-card execution-card"><p className="repair-eyebrow eyebrow">FAILED QUALITY VERIFICATION</p><h2>Open corrective work</h2>
    {record.sourceFailure ? <Checks checks={record.sourceFailure.checks} /> : <p>No unresolved failed inspection is available.</p>}
    {record.permissions.canOpen ? <form onSubmit={event => { event.preventDefault(); mutate('post', 'open', { reason, technicianId }); }}><fieldset disabled={busy}>
      <Technician technicians={technicians} value={technicianId} onChange={setTechnicianId} manager={record.permissions.isManager} />
      <label className="repair-field wide f4-field-full">Reason for failure and corrective work<textarea required maxLength="4000" value={reason} onChange={event => setReason(event.target.value)} /></label>
      <div className="f4-record-actions form-actions"><button className="repair-primary-btn primary">Open rework record</button></div>
    </fieldset></form> : <p>Rework must start from failed F5 checks before final case closure. Completed repair records remain read-only.</p>}
  </section>;
}
function Plan({ record, technicians, inventory, mutate, busy, setDirty }) {
  const r = record.rework;
  const initial = () => ({ technicianId: record.assignedTechnician, notes: r.notes || '',
    tasks: r.tasks.map(({ id, title, status, action, blockedReason }) => ({ id, title, status, action, blockedReason })),
    requiredParts: r.requiredParts.map(({ id, partId, quantity, reason, cancelled, cancellationReason }) => ({ id, partId, quantity, reason, cancelled, cancellationReason })) });
  const [form, setForm] = useState(initial);
  const [changed, setChanged] = useState(false);
  const editable = record.permissions.canEdit && record.permissions.approvalReady && r.state !== 'Awaiting retest';
  const change = next => { setForm(next); setChanged(true); setDirty(true); };
  const task = (index, field, value) => change({ ...form, tasks: form.tasks.map((row, i) => i === index ? { ...row, [field]: value } : row) });
  const part = (index, field, value) => change({ ...form, requiredParts: form.requiredParts.map((row, i) => i === index ? { ...row, [field]: value } : row) });
  return <section className="repair-list-card f4-rework-card execution-card"><div className="repair-list-heading section-title"><div><p className="repair-eyebrow eyebrow">CORRECTIVE WORK</p><h2>Rework plan &amp; actions</h2></div><span className="repair-status status">{r.state}</span></div>
    <p className="ex-multiline"><b>Reason:</b> {r.reason}</p>
    {!record.permissions.approvalReady && record.permissions.canEdit && <div className="repair-alert f4-alert-warning notice ex-warning">Corrective work is paused until the revised quotation is accepted through Feature 1.</div>}
    {changed && <p role="status">Unsaved changes — save the plan before other actions.</p>}
    <form onSubmit={event => { event.preventDefault(); mutate('patch', 'plan', { ...form, requiredParts: form.requiredParts.map(row => ({ ...row, quantity: Number(row.quantity) })) }); }}><fieldset disabled={!editable || busy}>
      <Technician technicians={technicians} value={form.technicianId} onChange={value => change({ ...form, technicianId: value })} manager={record.permissions.isManager} />
      <label className="repair-field wide f4-field-full">Corrective work notes<textarea maxLength="8000" value={form.notes} onChange={event => change({ ...form, notes: event.target.value })} /></label>
      <h3>Corrective tasks</h3>{!form.tasks.length && <p>Add the corrective actions needed for the failed checks.</p>}
      {form.tasks.map((row, index) => <div className="f4-record-card repair-task" key={row.id || `task-${index}`}>
        <label className="repair-field">Task {index + 1}<input required maxLength="300" value={row.title} onChange={event => task(index, 'title', event.target.value)} /></label>
        <label className="repair-field wide f4-field-full">Status<select value={row.status} onChange={event => task(index, 'status', event.target.value)}>{['Pending', 'In progress', 'Done', 'Blocked'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="repair-field wide f4-field-full">Corrective action and observations<textarea required={row.status === 'Done'} maxLength="4000" value={row.action} onChange={event => task(index, 'action', event.target.value)} /></label>
        {row.status === 'Blocked' && <label className="repair-field wide f4-field-full">Blocking reason<textarea required maxLength="4000" value={row.blockedReason} onChange={event => task(index, 'blockedReason', event.target.value)} /></label>}
        {!row.id && <button type="button" className="text-btn" onClick={() => change({ ...form, tasks: form.tasks.filter((_, i) => i !== index) })}>Remove unsaved task</button>}
      </div>)}
      <button type="button" className="repair-secondary-btn secondary" disabled={form.tasks.length >= 100} onClick={() => change({ ...form, tasks: [...form.tasks, { title: '', status: 'Pending', action: '', blockedReason: '' }] })}>+ Add corrective task</button>
      <h3>Required parts</h3><p className="ex-hint">Planning checks compatibility and shows stock. Quantities are reduced only when consumption is recorded below.</p>
      {form.requiredParts.map((row, index) => {
        const saved = r.requiredParts.find(item => item.id === row.id);
        return <div className="f4-record-card repair-task" key={row.id || `part-${index}`}>
          <label className="repair-field">Shared inventory part<select required disabled={Boolean(row.id)} value={row.partId} onChange={event => part(index, 'partId', event.target.value)}><option value="">Choose a compatible part</option>
            {row.partId && !inventory.parts.some(item => item._id === row.partId) && <option value={row.partId}>{saved?.partCode} · {saved?.name || 'Saved requirement'}</option>}
            {inventory.parts.map(item => <option key={item._id} value={item._id} disabled={!item.compatible}>{item.partCode} · {item.name} · stock {item.availableQuantity}{!item.compatible ? ' · incompatible' : ''}</option>)}
          </select></label>
          <label className="repair-field wide f4-field-full">Total quantity needed<input type="number" required min={Math.max(1, used(record, row.id))} max="1000" step="1" value={row.quantity} onChange={event => part(index, 'quantity', event.target.value)} /></label>
          <label className="repair-field wide f4-field-full">Why this part is needed<textarea required maxLength="1000" value={row.reason} onChange={event => part(index, 'reason', event.target.value)} /></label>
          {row.id && <p>Consumed: {used(record, row.id)} · stock at last planning: {saved?.availableAtPlanning ?? 'unknown'}</p>}
          {row.id && record.permissions.isManager && <label className="repair-field rw-inline"><input type="checkbox" checked={row.cancelled} onChange={event => part(index, 'cancelled', event.target.checked)} /> Cancel the remaining requirement</label>}
          {row.cancelled && <label className="repair-field wide f4-field-full">Cancellation reason<textarea required maxLength="1000" value={row.cancellationReason} onChange={event => part(index, 'cancellationReason', event.target.value)} /></label>}
          {!row.id && <button type="button" className="text-btn" onClick={() => change({ ...form, requiredParts: form.requiredParts.filter((_, i) => i !== index) })}>Remove unsaved requirement</button>}
        </div>;
      })}
      <button type="button" className="repair-secondary-btn secondary" disabled={form.requiredParts.length >= 50} onClick={() => change({ ...form, requiredParts: [...form.requiredParts, { partId: '', quantity: 1, reason: '', cancelled: false, cancellationReason: '' }] })}>+ Add required part</button>
      <div className="f4-record-actions form-actions">{changed && <button type="button" className="text-btn" onClick={() => { setForm(initial()); setChanged(false); setDirty(false); }}>Undo unsaved changes</button>}<button className="repair-primary-btn primary" disabled={!changed || !form.tasks.length}>Save corrective plan</button></div>
    </fieldset></form>
  </section>;
}
function Inventory({ record, inventory, searchParts, mutate, busy, dirty, setIssueDirty }) {
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ requirementId: '', quantity: 1, quotationItemIndex: '', scopeNote: '', withinApprovedScope: false });
  const [pending, setPending] = useState(null);
  const r = record.rework;
  const enabled = record.permissions.canEdit && record.permissions.approvalReady && r.state === 'Open';
  const change = next => { setForm(next); setIssueDirty(true); };
  const lines = (record.authorisedWork?.items || []).map((row, index) => ({ ...row, index })).filter(row => row.type === 'Part');
  async function save(event) {
    event.preventDefault();
    const body = pending || { ...form, quantity: Number(form.quantity), quotationItemIndex: Number(form.quotationItemIndex), quotationVersion: record.authorisedWork.version, operationId: crypto.randomUUID() };
    setPending(body);
    const result = await mutate('post', 'parts/consume', body, true);
    if (result === 'rejected') setPending(null);
  }
  return <section className="repair-list-card f4-rework-card execution-card"><p className="repair-eyebrow eyebrow">SHARED INVENTORY</p><h2>Parts compatibility &amp; consumption</h2>
    <form className="f4-heading-actions rw-search" onSubmit={event => { event.preventDefault(); searchParts(search, 1); }}><label className="repair-field">Search parts<input maxLength="100" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, code or compatible model" /></label><button className="repair-secondary-btn secondary" disabled={busy}>Search</button></form>
    <p>{inventory.total} shared inventory parts found.</p>
    {inventory.total === 0 && <p className="ex-hint">Ask the Inventory Officer to add compatible stock through Feature 2. Rework does not create inventory.</p>}
    <div className="repair-table-wrapper rw-table"><table><thead><tr><th>Part</th><th>Compatibility</th><th>Stock</th><th>Unit cost</th></tr></thead><tbody>{inventory.parts.map(part => <tr key={part._id}><td>{part.partCode} · {part.name}</td><td>{part.compatible ? 'Compatible' : 'Incompatible'}</td><td>{part.availableQuantity}</td><td>{money(part.unitCost)}</td></tr>)}</tbody></table></div>
    <div className="f4-record-actions form-actions"><button className="repair-secondary-btn secondary" disabled={busy || inventory.page <= 1} onClick={() => searchParts(search, inventory.page - 1)}>Previous parts</button><small>Page {inventory.page}</small><button className="repair-secondary-btn secondary" disabled={busy || inventory.page * 25 >= inventory.total} onClick={() => searchParts(search, inventory.page + 1)}>Next parts</button></div>
    {enabled && <form onSubmit={save}><fieldset disabled={busy || dirty}>
      {pending && <div className="repair-alert f4-alert-warning notice ex-warning">The last issue may have reached the server. Retry the same operation below, or refresh and check consumption history before creating another issue.</div>}
      <fieldset disabled={Boolean(pending)}>
        <label className="repair-field wide f4-field-full">Saved part requirement<select required value={form.requirementId} onChange={event => change({ ...form, requirementId: event.target.value })}><option value="">Choose a saved requirement</option>{r.requiredParts.filter(row => !row.cancelled).map(row => <option key={row.id} value={row.id} disabled={used(record, row.id) >= row.quantity}>{row.partCode} · {row.name} · {row.quantity - used(record, row.id)} remaining</option>)}</select></label>
        <div className="repair-form-grid grid two wide"><label className="repair-field">Approved quotation Part line<select required value={form.quotationItemIndex} onChange={event => change({ ...form, quotationItemIndex: event.target.value })}><option value="">Choose a Part line</option>{lines.map(row => <option key={row.index} value={row.index}>{row.description} · approved quantity {row.quantity}</option>)}</select></label><label className="repair-field">Quantity<input type="number" required min="1" max="1000" step="1" value={form.quantity} onChange={event => change({ ...form, quantity: event.target.value })} /></label></div>
        <label className="repair-field wide f4-field-full">How this part matches the accepted scope<textarea required maxLength="1000" value={form.scopeNote} onChange={event => change({ ...form, scopeNote: event.target.value })} /></label>
        <label className="rw-inline wide"><input type="checkbox" required checked={form.withinApprovedScope} onChange={event => change({ ...form, withinApprovedScope: event.target.checked })} /> I confirm this issue is within the accepted repair scope and quantities.</label>
      </fieldset>
      <div className="f4-record-actions form-actions">{!pending && <button type="button" className="text-btn" onClick={() => { setForm({ requirementId: '', quantity: 1, quotationItemIndex: '', scopeNote: '', withinApprovedScope: false }); setIssueDirty(false); }}>Reset selection</button>}<button className="repair-primary-btn primary">{pending ? 'Retry same stock issue' : 'Record parts consumption'}</button></div>
    </fieldset></form>}
    <h3>Rework consumption history</h3>{(record.partsUsed || []).filter(row => row.reworkId === r.id).map(row => <p key={row.operationId}>{row.partName} · {row.quantity} × {money(row.unitCost)} · {when(row.consumedAt)} · {row.actorName}<br /><small>{row.scopeNote} · quotation v{row.quotationVersion}</small></p>)}
  </section>;
}
function Testing({ record, mutate, busy, disabled, setTestDirty }) {
  const r = record.rework, attempt = r.attempts.at(-1);
  const [checks, setChecks] = useState(() => (attempt?.checks || []).map(({ name, result, notes }) => ({ name, result, notes })));
  function edit(index, field, value) { setChecks(rows => rows.map((row, i) => i === index ? { ...row, [field]: value } : row)); setTestDirty(true); }
  return <section className="repair-list-card f4-rework-card execution-card"><p className="repair-eyebrow eyebrow">QUALITY VERIFICATION</p><h2>Repeat testing</h2>
    {record.permissions.canEdit && r.state === 'Open' && <><p>Save completed corrective actions and record all required parts before submitting. A new failed attempt requires further recorded corrective actions.</p><button className="repair-secondary-btn secondary" disabled={busy || disabled || !record.permissions.approvalReady} onClick={() => mutate('post', 'submit', {})}>Submit for repeat testing</button></>}
    {r.state === 'Awaiting retest' && <form onSubmit={event => { event.preventDefault(); mutate('post', 'inspection', { attemptId: attempt.id, checks }); }}><fieldset disabled={busy || disabled || !record.permissions.approvalReady}><p>Attempt {attempt.number} · quotation v{attempt.quotationVersion}</p>
      {checks.map((check, index) => <div className="f4-record-card repair-task" key={index}><label className="repair-field">Test name<input maxLength="200" required readOnly={index < attempt.checks.length} value={check.name} onChange={event => edit(index, 'name', event.target.value)} /></label><label className="repair-field wide f4-field-full">Result<select required value={check.result} onChange={event => edit(index, 'result', event.target.value)}><option value="Pending">Choose Pass or Fail</option><option>Pass</option><option>Fail</option></select></label><label className="repair-field wide f4-field-full">Supporting test notes<textarea required maxLength="4000" value={check.notes} onChange={event => edit(index, 'notes', event.target.value)} /></label></div>)}
      <button type="button" className="repair-secondary-btn secondary" disabled={checks.length >= 50} onClick={() => { setChecks([...checks, { name: '', result: 'Pending', notes: '' }]); setTestDirty(true); }}>+ Add device-specific test</button>
      <div className="f4-record-actions form-actions"><button className="repair-primary-btn primary">Save repeat-test results</button></div>
    </fieldset></form>}
    {r.state === 'Verified' && <div className="repair-alert f4-alert-info notice">All repeat tests passed. Review the final outcome below to close the rework and mark ready for return.</div>}
    <h3>Previous repeat-test attempts</h3>{!r.attempts.length && <p>No repeat tests submitted yet.</p>}{[...r.attempts].reverse().map(item => <details className="f4-record-note history-entry" key={item.id}><summary>Attempt {item.number} · {item.result} · {when(item.completedAt || item.submittedAt)}</summary><p>Quotation v{item.quotationVersion} · corrective revision {item.revision} · {item.inspectorName || 'Not yet inspected'}</p>{item.cancellationReason && <p>{item.cancellationReason}</p>}<Checks checks={item.checks} /><h4>Corrective actions for this attempt</h4>{item.tasks.map(task => <p key={task.id}><b>{task.title}</b> · {task.responsibleName}<br />{task.action}</p>)}</details>)}
  </section>;
}
function Outcome({ record, mutate, busy, disabled }) {
  const [outcome, setOutcome] = useState('Unsuccessful');
  const [reason, setReason] = useState('');
  const [quoteReason, setQuoteReason] = useState('');
  const r = record.rework;
  if (!record.permissions.canEdit) return <section className="repair-list-card f4-rework-card execution-card"><h2>Final outcome</h2><p>{r.outcome} · {r.outcomeReason} · {when(r.closedAt)}</p></section>;
  return <section className="repair-list-card f4-rework-card execution-card"><h2>Final outcome</h2><p>Successful closure requires every repeat test to pass for the current approved scope. Return delivery and invoice clearance remain separate steps.</p>
    <button className="repair-primary-btn primary" disabled={busy || disabled || r.state !== 'Verified' || !record.permissions.approvalReady} onClick={() => { if (window.confirm('Close this rework as repaired and ready for return?')) mutate('patch', 'outcome', { outcome: 'Repaired', reason: '' }); }}>Close successfully &amp; mark ready for return</button>
    <details className="repair-field wide f4-field-full"><summary>Repair cannot be completed</summary><form onSubmit={event => { event.preventDefault(); if (window.confirm('Close the rework and repair case with this outcome?')) mutate('patch', 'outcome', { outcome, reason }); }}><fieldset disabled={busy || disabled}><label className="repair-field wide f4-field-full">Outcome<select value={outcome} onChange={event => setOutcome(event.target.value)}><option>Unsuccessful</option><option>Unrepairable</option></select></label><label className="repair-field wide f4-field-full">Reason<textarea required maxLength="4000" value={reason} onChange={event => setReason(event.target.value)} /></label><div className="f4-record-actions form-actions"><button className="repair-secondary-btn secondary">Close with reason</button></div></fieldset></form></details>
    {record.permissions.isManager && <details className="repair-field wide f4-field-full"><summary>Additional work or parts need renewed customer approval</summary><p>This pauses corrective work. Use Feature 1 to issue the revised quotation and obtain customer approval, then refresh this record and review the plan.</p><form onSubmit={event => { event.preventDefault(); mutate('patch', 'requote', { reason: quoteReason }); }}><fieldset disabled={busy || disabled || !record.permissions.approvalReady}><label className="repair-field">Reason for revised scope or prices<textarea required maxLength="4000" value={quoteReason} onChange={event => setQuoteReason(event.target.value)} /></label><div className="f4-record-actions form-actions"><button className="repair-secondary-btn secondary">Pause for revised quotation</button></div></fieldset></form></details>}
  </section>;
}
function Detail({ record, technicians, inventory, searchParts, mutate, busy, dirty, setDirty, issueDirty, setIssueDirty, testDirty, setTestDirty }) {
  const staff = record.authorisedWork !== undefined;
  const r = record.rework;
  if (!staff) return <section className="repair-list-card f4-rework-card execution-card"><h2>Rework status</h2>{r ? <><p>{r.state} · {r.attemptCount} repeat-test attempts</p><p>Latest test: {r.lastTestResult || 'Not submitted'}</p><p>Outcome: {r.outcome} {r.outcomeReason}</p></> : <p>No rework record is available for this case.</p>}</section>;
  return <><details className="repair-list-card panel"><summary>Diagnosis &amp; approved work</summary><p>{record.diagnosis}</p><p>Quotation v{record.authorisedWork?.version} · {record.authorisedWork?.status}</p><p className="ex-multiline">{record.authorisedWork?.scope}</p></details>
    {!r ? <OpenRecord record={record} technicians={technicians} mutate={mutate} busy={busy} /> : <>
      <details className="repair-list-card panel"><summary>Original failed inspection</summary><p className="ex-multiline">{r.reason}</p><p>Opened {when(r.openedAt)} · {r.openedByName}</p><Checks checks={r.source.checks} /></details>
      <Plan record={record} technicians={technicians} inventory={inventory} mutate={mutate} busy={busy || issueDirty || testDirty} setDirty={setDirty} />
      <Inventory record={record} inventory={inventory} searchParts={searchParts} mutate={mutate} busy={busy || testDirty} dirty={dirty} setIssueDirty={setIssueDirty} />
      <Testing record={record} mutate={mutate} busy={busy} disabled={dirty || issueDirty} setTestDirty={setTestDirty} />
      <Outcome record={record} mutate={mutate} busy={busy} disabled={dirty || issueDirty || testDirty} />
      <section className="repair-list-card f4-rework-card execution-card"><h2>Saved rework history</h2>{[...r.history].reverse().map((entry, index) => <details className="f4-record-note history-entry" key={index}><summary>{when(entry.recordedAt)} · {entry.event} · {entry.actorName}</summary>{entry.reason && <p className="ex-multiline">{entry.reason}</p>}{entry.tasks?.map(task => <p key={task.id}>{task.title} · {task.status} · {task.responsibleName}<br />{task.action}{task.blockedReason ? ` · ${task.blockedReason}` : ''}</p>)}{entry.requiredParts?.map(row => <p key={row.id}>{row.partCode} · {row.quantity} · {row.cancelled ? `Cancelled: ${row.cancellationReason}` : row.reason}</p>)}{entry.result && <p>{entry.result}</p>}{entry.outcome && <p>{entry.outcome}</p>}</details>)}</section>
    </>}
  </>;
}
export default function ReworkWorkspace() {
  const session = getSession()
  const role = session.user.role;
  const staff = ['Manager', 'Admin', 'Technician'].includes(role);
  const caseId = useSyncExternalStore(subscribe, snapshot);
  const [record, setRecord] = useState(null), [data, setData] = useState({ cases: [], total: 0 });
  const [inventory, setInventory] = useState({ parts: [], page: 1, total: 0 });
  const [technicians, setTechnicians] = useState([]), [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false), [issueDirty, setIssueDirty] = useState(false), [testDirty, setTestDirty] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const requestKey = `${caseId}-${page}-${refreshKey}`;
  const unsaved = dirty || issueDirty || testDirty;
  useEffect(() => {
    const listener = event => { if (unsaved || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', listener); return () => window.removeEventListener('beforeunload', listener);
  }, [unsaved, busy]);
  useEffect(() => {
    let active = true;
    const url = caseId ? `/rework/cases/${caseId}` : `/rework/cases?page=${page}`;
    Promise.all([API.get(url), staff ? API.get('/rework/technicians') : Promise.resolve({ data: [] }), caseId && staff ? API.get(`/rework/cases/${caseId}/parts`) : Promise.resolve({ data: { parts: [], page: 1, total: 0 } })])
      .then(([response, people, stock]) => { if (!active) return; if (caseId) setRecord(response.data); else setData(response.data); setTechnicians(people.data); setInventory(stock.data); setDirty(false); setIssueDirty(false); setTestDirty(false); })
      .catch(err => { if (active) { setRecord(null); setError(err.response?.data?.message || 'Could not contact the API. Check that the backend is running.'); } })
      .finally(() => { if (active) { setLoading(false); setLoadedKey(`${caseId}-${page}-${refreshKey}`); } });
    return () => { active = false; };
  }, [caseId, page, refreshKey, staff]);
  const resetDrafts = () => { setDirty(false); setIssueDirty(false); setTestDirty(false); };
  function refresh() { if (busy || (unsaved && !window.confirm('Refresh and discard unsaved fields? If a stock request was uncertain, check its saved history before issuing again.'))) return; resetDrafts(); setLoading(true); setError(''); setNotice(''); setRecord(null); setRefreshKey(value => value + 1); }
  function go(id = '') { if (busy || (unsaved && !window.confirm('Leave with unsaved changes?'))) return; resetDrafts(); setRecord(null); setLoading(true); setError(''); setNotice(''); window.location.hash = id ? `case/${id}` : ''; }
  async function mutate(method, path, body, stockIssue = false) {
    if (busy) return 'uncertain';
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await API[method](`/rework/cases/${record._id}/${path}`, { ...body, expectedVersion: record.__v });
      setRecord(result.data); resetDrafts(); setNotice('Saved successfully.');
      if (staff) { try { setInventory((await API.get(`/rework/cases/${record._id}/parts`)).data); } catch { /* Case mutation is already confirmed; refresh stock separately. */ } }
      return 'saved';
    } catch (err) {
      const uncertain = stockIssue && (!err.response || err.response.status >= 500);
      setError(uncertain ? 'Stock issue result is uncertain. Retry the same operation or refresh and check consumption history before issuing again.' : err.response?.data?.message || 'Could not save. Check the backend and refresh the case.');
      return uncertain ? 'uncertain' : 'rejected';
    } finally { setBusy(false); }
  }
  async function searchParts(search, nextPage) { try { setInventory((await API.get(`/rework/cases/${record._id}/parts`, { params: { search, page: nextPage } })).data); } catch (err) { setError(err.response?.data?.message || 'Could not load inventory.'); } }
    return (
      <div className="repair-page f4-workspace dashboard-page rework-shell rework-page">
          <header className="repair-page-header rework-page-header">
              <div>
                  <p className="repair-eyebrow eyebrow">REPAIR MANAGEMENT / QUALITY CONTROL</p>
                  <h1>
                      {caseId
                          ? record?.caseNumber || "Repair case"
                          : "Failed-test rework"}
                  </h1>
                  <p className="rework-subtitle">
                      Manage corrective actions, required parts and repeat
                      quality inspections.
                  </p>
              </div>

              <div className="f4-heading-actions rework-header-actions">
                  {caseId && (
                      <button
                          className="repair-secondary-btn secondary"
                          disabled={busy}
                          onClick={() => go()}
                      >
                          Back to cases
                      </button>
                  )}

                  <button
                      className="repair-secondary-btn secondary"
                      disabled={busy}
                      onClick={refresh}
                  >
                      Refresh
                  </button>
              </div>
          </header>

          {error && (
              <div className="repair-alert f4-alert-error notice ex-error" role="alert">
                  {error}
              </div>
          )}

          {notice && (
              <div className="repair-alert f4-alert-info notice" role="status">
                  {notice}
              </div>
          )}

          {loading || loadedKey !== requestKey ? (
              <section className="panel rework-loading">
                  <p role="status">Loading rework records…</p>
              </section>
          ) : !caseId ? (
              <>
                  <section className="repair-list-card panel">
                      <div className="repair-list-heading section-title">
                          <div>
                              <p className="repair-eyebrow eyebrow">QUALITY FOLLOW-UP</p>
                              <h2>
                                  {staff
                                      ? "Failed inspections & rework records"
                                      : "Your rework status"}
                              </h2>
                          </div>
                      </div>

                      {!data.cases.length ? (
                          <div className="repair-empty rework-empty">
                              <h3>No rework records found</h3>
                              <p>
                                  {staff
                                      ? "Save a failed quality check through Feature 5 before opening a rework record."
                                      : "There are currently no rework records available for your account."}
                              </p>
                          </div>
                      ) : (
                          <div className="f4-record-list case-list">
                              {data.cases.map(item => (
                                  <button
                                      className="f4-record-card case-row"
                                      key={item._id}
                                      onClick={() => go(item._id)}
                                  >
                                      <span className="device-icon">⌁</span>

                                      <span className="rework-case-copy">
                                          <b>
                                              {[item.device.brand, item.device.model]
                                                  .filter(Boolean)
                                                  .join(" ") || "Device"}
                                          </b>
                                          <small>
                                              {item.caseNumber}
                                              {item.customerName
                                                  ? ` · ${item.customerName}`
                                                  : ""}
                                          </small>
                                      </span>

                                      <span className="repair-status status">
                                          {item.rework?.state || "Failed inspection"}
                                      </span>

                                      <span className="arrow">→</span>
                                  </button>
                              ))}
                          </div>
                      )}
                  </section>

                  <div className="f4-pagination form-actions rework-pagination">
                      <button
                          className="repair-secondary-btn secondary"
                          disabled={page <= 1}
                          onClick={() => {
                              setLoading(true);
                              setPage(value => value - 1);
                          }}
                      >
                          Previous
                      </button>

                      <small>
                          Page {page} · {data.total} records
                      </small>

                      <button
                          className="repair-secondary-btn secondary"
                          disabled={page * 25 >= data.total}
                          onClick={() => {
                              setLoading(true);
                              setPage(value => value + 1);
                          }}
                      >
                          Next
                      </button>
                  </div>
              </>
          ) : record ? (
              <>
                  <div className="repair-list-card f4-record-card rework-case-heading">
                      <div>
                          <p className="repair-eyebrow eyebrow">REPAIR CASE DETAILS</p>
                          <h2>
                              {[record.device.brand, record.device.model]
                                  .filter(Boolean)
                                  .join(" ") || "Repair case"}
                          </h2>
                          <p>
                              {record.caseNumber}
                              {record.customerName
                                  ? ` · ${record.customerName}`
                                  : ""}
                          </p>
                      </div>

                      <span className="repair-status status">{record.status}</span>
                  </div>

                  <div className="repair-list-heading rework-section-heading">
                      <div>
                          <h2>Corrective work & repeat testing</h2>
                          <p>
                              Track corrective actions, inventory consumption
                              and quality verification.
                          </p>
                      </div>
                  </div>

                  <Detail
                      key={`${record._id}-${record.__v}`}
                      {...{
                          record,
                          technicians,
                          inventory,
                          searchParts,
                          mutate,
                          busy,
                          dirty,
                          setDirty,
                          issueDirty,
                          setIssueDirty,
                          testDirty,
                          setTestDirty
                      }}
                  />
              </>
          ) : (
              <section className="repair-list-card panel">
                  <h2>Unable to load repair case</h2>
                  <p>Refresh the page and try again.</p>
              </section>
          )}
      </div>
  );
}
